// tests/import.test.js
// Import service tests — CSV parsing, question validation,
// file type detection, edge cases.

const {
  parseCSV,
  parseExcel,
  validateQuestions,
  detectFileType,
  parseQuestionsFromFile,
  generateCSVTemplate,
  QUESTION_TYPES,
} = require("../src/services/import");

// ═══════════════════════════════════════════════════════
// CSV PARSING
// ═══════════════════════════════════════════════════════
describe("CSV Parsing", () => {
  it("should map numeric type codes 1/2/3 to supported question types", () => {
    const csv = `type (1=mcq,2=true/false,3=short_question),question,option_a,option_b,option_c,option_d,correct_answer,point (optional, default=1),time_limit (optional)
1,"What is 2+2?",3,4,5,6,B,10,30
2,"Earth is flat",,,,,false,,
3,"What is H2O?",,,,,water,,`;

    const results = parseCSV(Buffer.from(csv));
    expect(results).toHaveLength(3);
    expect(results[0].type).toBe("multiple_choice");
    expect(results[1].type).toBe("true_false");
    expect(results[2].type).toBe("short_answer");
  });

  it("should default point to 1 when optional point column is empty", () => {
    const csv = `type (1=mcq,2=true/false,3=short_question),question,option_a,option_b,option_c,option_d,correct_answer,point (optional, default=1),time_limit (optional)
1,"What is 2+2?",3,4,5,6,B,,30`;

    const results = parseCSV(Buffer.from(csv));
    expect(results).toHaveLength(1);
    expect(results[0].points).toBe(1);
  });

  it("should set time_limit to null when optional time_limit column is empty", () => {
    const csv = `type (1=mcq,2=true/false,3=short_question),question,option_a,option_b,option_c,option_d,correct_answer,point (optional, default=1),time_limit (optional)
1,"What is 2+2?",3,4,5,6,B,10,`;

    const results = parseCSV(Buffer.from(csv));
    expect(results).toHaveLength(1);
    expect(results[0].time_limit).toBeNull();
  });

  it("should parse a well-formed CSV", () => {
    const csv = `question,type,option_a,option_b,option_c,option_d,correct_answer,time_limit,points
"What is 2+2?",multiple_choice,3,4,5,6,B,30,10
"Earth is flat",true_false,,,,,false,15,5`;

    const results = parseCSV(Buffer.from(csv));
    expect(results).toHaveLength(2);

    expect(results[0].question).toBe("What is 2+2?");
    expect(results[0].type).toBe("multiple_choice");
    expect(results[0].options).toHaveLength(4);
    expect(results[0].correct_answer).toBe("B");
    expect(results[0].time_limit).toBe(30);
    expect(results[0].points).toBe(10);

    expect(results[1].type).toBe("true_false");
    expect(results[1].correct_answer).toBe("false");
  });

  it("should handle various column names", () => {
    const csv = `q,question_type,a,b,c,d,answer,time,score
"What colour is the sky?",mc,Red,Blue,Green,Yellow,B,20,15`;

    const results = parseCSV(Buffer.from(csv));
    expect(results).toHaveLength(1);
    expect(results[0].question).toBe("What colour is the sky?");
    expect(results[0].type).toBe("multiple_choice");
    expect(results[0].correct_answer).toBe("B");
    expect(results[0].time_limit).toBe(20);
    expect(results[0].points).toBe(15);
  });

  it("should normalize type aliases", () => {
    const csv = `question,type,option_a,option_b,correct_answer
"Q1",mc,A,B,A
"Q2",tf,,,true
"Q3",short,,,water`;

    const results = parseCSV(Buffer.from(csv));
    expect(results[0].type).toBe("multiple_choice");
    expect(results[1].type).toBe("true_false");
    expect(results[2].type).toBe("short_answer");
  });

  it("should normalize true/false answer aliases", () => {
    const csv = `question,type,correct_answer
"Q1",true_false,t
"Q2",true_false,f
"Q3",true_false,yes
"Q4",true_false,no
"Q5",true_false,1
"Q6",true_false,0`;

    const results = parseCSV(Buffer.from(csv));
    expect(results[0].correct_answer).toBe("true");
    expect(results[1].correct_answer).toBe("false");
    expect(results[2].correct_answer).toBe("true");
    expect(results[3].correct_answer).toBe("false");
    expect(results[4].correct_answer).toBe("true");
    expect(results[5].correct_answer).toBe("false");
  });

  it("should clamp time_limit to 5-300 range", () => {
    const csv = `question,type,option_a,option_b,correct_answer,time_limit
"Q1",multiple_choice,A,B,A,1
"Q2",multiple_choice,A,B,A,500`;

    const results = parseCSV(Buffer.from(csv));
    expect(results[0].time_limit).toBe(5); // too low → clamped to 5
    expect(results[1].time_limit).toBe(300); // too high → clamped to 300
  });

  it("should clamp points to 1-100 range", () => {
    const csv = `question,type,option_a,option_b,correct_answer,points
"Q1",multiple_choice,A,B,A,0
"Q2",multiple_choice,A,B,A,200`;

    const results = parseCSV(Buffer.from(csv));
    expect(results[0].points).toBe(1); // too low → default 1
    expect(results[1].points).toBe(100); // too high → clamped to 100
  });

  it("should handle empty CSV gracefully", () => {
    const csv = `question,type,correct_answer`;
    const results = parseCSV(Buffer.from(csv));
    expect(results).toHaveLength(0);
  });

  it("should include row numbers in results", () => {
    const csv = `question,type,correct_answer
"Q1",short_answer,answer1
"Q2",short_answer,answer2`;

    const results = parseCSV(Buffer.from(csv));
    expect(results[0].rowNumber).toBe(2); // header is row 1
    expect(results[1].rowNumber).toBe(3);
  });
});

// ═══════════════════════════════════════════════════════
// QUESTION VALIDATION
// ═══════════════════════════════════════════════════════
describe("Question Validation", () => {
  it("should accept valid multiple choice question", () => {
    const questions = [
      {
        rowNumber: 2,
        question: "What is 2+2?",
        type: "multiple_choice",
        options: [
          { label: "A", text: "3" },
          { label: "B", text: "4" },
          { label: "C", text: "5" },
          { label: "D", text: "6" },
        ],
        correct_answer: "B",
        time_limit: 30,
        points: 10,
      },
    ];

    const { valid, invalid } = validateQuestions(questions);
    expect(valid).toHaveLength(1);
    expect(invalid).toHaveLength(0);
  });

  it("should accept valid true/false question", () => {
    const questions = [
      {
        rowNumber: 2,
        question: "The earth is round",
        type: "true_false",
        options: [],
        correct_answer: "true",
        time_limit: 15,
        points: 5,
      },
    ];

    const { valid, invalid } = validateQuestions(questions);
    expect(valid).toHaveLength(1);
    expect(invalid).toHaveLength(0);
  });

  it("should accept valid short answer question", () => {
    const questions = [
      {
        rowNumber: 2,
        question: "What is H2O?",
        type: "short_answer",
        options: [],
        correct_answer: "water",
        time_limit: 30,
        points: 10,
      },
    ];

    const { valid, invalid } = validateQuestions(questions);
    expect(valid).toHaveLength(1);
    expect(invalid).toHaveLength(0);
  });

  it("should reject question with short text", () => {
    const { valid, invalid } = validateQuestions([
      {
        rowNumber: 2,
        question: "Hi",
        type: "multiple_choice",
        options: [
          { label: "A", text: "1" },
          { label: "B", text: "2" },
        ],
        correct_answer: "A",
        time_limit: 30,
        points: 10,
      },
    ]);

    expect(valid).toHaveLength(0);
    expect(invalid).toHaveLength(1);
    expect(invalid[0].errors[0]).toContain("min 3 characters");
  });

  it("should reject MC question with fewer than 2 options", () => {
    const { valid, invalid } = validateQuestions([
      {
        rowNumber: 2,
        question: "What is something?",
        type: "multiple_choice",
        options: [{ label: "A", text: "Only one" }],
        correct_answer: "A",
        time_limit: 30,
        points: 10,
      },
    ]);

    expect(invalid).toHaveLength(1);
    expect(invalid[0].errors[0]).toContain("at least 2 options");
  });

  it("should reject MC question with wrong correct_answer label", () => {
    const { valid, invalid } = validateQuestions([
      {
        rowNumber: 2,
        question: "What is this?",
        type: "multiple_choice",
        options: [
          { label: "A", text: "1" },
          { label: "B", text: "2" },
        ],
        correct_answer: "Z",
        time_limit: 30,
        points: 10,
      },
    ]);

    expect(invalid).toHaveLength(1);
    expect(invalid[0].errors[0]).toContain("doesn't match options");
  });

  it("should reject true/false with invalid answer", () => {
    const { valid, invalid } = validateQuestions([
      {
        rowNumber: 2,
        question: "Is this valid?",
        type: "true_false",
        options: [],
        correct_answer: "maybe",
        time_limit: 15,
        points: 5,
      },
    ]);

    expect(invalid).toHaveLength(1);
    expect(invalid[0].errors[0]).toContain('must be "true" or "false"');
  });

  it("should accept short answer with empty correct_answer", () => {
    const { valid, invalid } = validateQuestions([
      {
        rowNumber: 2,
        question: "What is something?",
        type: "short_answer",
        options: [],
        correct_answer: "",
        time_limit: 30,
        points: 10,
      },
    ]);

    expect(valid).toHaveLength(1);
    expect(invalid).toHaveLength(0);
  });

  it("should reject invalid question type", () => {
    const { valid, invalid } = validateQuestions([
      {
        rowNumber: 2,
        question: "What type am I?",
        type: "essay",
        options: [],
        correct_answer: "anything",
        time_limit: 30,
        points: 10,
      },
    ]);

    expect(invalid).toHaveLength(1);
    expect(invalid[0].errors[0]).toContain("Invalid type");
  });

  it("should reject invalid numeric type code", () => {
    const { valid, invalid } = validateQuestions([
      {
        rowNumber: 2,
        question: "What is this?",
        type: "9",
        options: [
          { label: "A", text: "1" },
          { label: "B", text: "2" },
        ],
        correct_answer: "A",
        time_limit: 30,
        points: 10,
      },
    ]);

    expect(valid).toHaveLength(0);
    expect(invalid).toHaveLength(1);
    expect(invalid[0].errors[0]).toContain("Invalid type");
  });

  it("should separate valid from invalid in batch", () => {
    const questions = [
      {
        rowNumber: 2,
        question: "Valid Q1",
        type: "true_false",
        options: [],
        correct_answer: "true",
        time_limit: 15,
        points: 5,
      },
      {
        rowNumber: 3,
        question: "Hi", // too short
        type: "multiple_choice",
        options: [],
        correct_answer: "",
        time_limit: 30,
        points: 10,
      },
      {
        rowNumber: 4,
        question: "Valid Q2",
        type: "short_answer",
        options: [],
        correct_answer: "yes",
        time_limit: 30,
        points: 10,
      },
    ];

    const { valid, invalid } = validateQuestions(questions);
    expect(valid).toHaveLength(2);
    expect(invalid).toHaveLength(1);
    expect(invalid[0].rowNumber).toBe(3);
  });
});

// ═══════════════════════════════════════════════════════
// FILE TYPE DETECTION
// ═══════════════════════════════════════════════════════
describe("File Type Detection", () => {
  it("should detect CSV files", () => {
    expect(detectFileType("questions.csv")).toBe("csv");
    expect(detectFileType("QUESTIONS.CSV")).toBe("csv");
  });

  it("should detect Excel files", () => {
    expect(detectFileType("questions.xlsx")).toBe("excel");
    expect(detectFileType("questions.xls")).toBe("excel");
    expect(detectFileType("QUESTIONS.XLSX")).toBe("excel");
  });

  it("should return unknown for unsupported files", () => {
    expect(detectFileType("questions.pdf")).toBe("unknown");
    expect(detectFileType("questions.txt")).toBe("unknown");
    expect(detectFileType("questions.json")).toBe("unknown");
  });
});

// ═══════════════════════════════════════════════════════
// CSV TEMPLATE
// ═══════════════════════════════════════════════════════
describe("CSV Template Generation", () => {
  it("should generate valid CSV template", () => {
    const template = generateCSVTemplate();

    expect(template).toBeTruthy();
    expect(template).toContain("question");
    expect(template).toContain("type");
    expect(template).toContain("correct_answer");
    expect(template).toContain("time_limit");
    expect(template).toContain("point");
  });

  it("should include only the header row", () => {
    const template = generateCSVTemplate();
    const lines = template.split("\n");

    expect(lines.length).toBe(1);
  });

  it("should be parseable by parseCSV", () => {
    const template = generateCSVTemplate();
    const questions = parseCSV(Buffer.from(template));

    expect(questions).toHaveLength(0);
  });

  it("should allow imported short answer rows without correct_answer", () => {
    const csv = `question,type,correct_answer
"Explain photosynthesis",short_answer,`;

    const questions = parseCSV(Buffer.from(csv));
    const { valid, invalid } = validateQuestions(questions);

    expect(questions[0].correct_answer).toBe("");
    expect(valid).toHaveLength(1);
    expect(invalid).toHaveLength(0);
  });

  it("should produce no rows to validate when parsed", () => {
    const template = generateCSVTemplate();
    const questions = parseCSV(Buffer.from(template));
    const { valid, invalid } = validateQuestions(questions);

    expect(valid).toHaveLength(0);
    expect(invalid).toHaveLength(0);
  });
});

// ═══════════════════════════════════════════════════════
// PARSE FROM FILE
// ═══════════════════════════════════════════════════════
describe("parseQuestionsFromFile", () => {
  it("should parse CSV file by filename", () => {
    const csv = `question,type,option_a,option_b,correct_answer
"Test Q",multiple_choice,Yes,No,A`;

    const result = parseQuestionsFromFile(Buffer.from(csv), "test.csv");
    expect(result.fileType).toBe("csv");
    expect(result.questions).toHaveLength(1);
  });

  it("should throw for unsupported file types", () => {
    expect(() => {
      parseQuestionsFromFile(Buffer.from("data"), "test.pdf");
    }).toThrow("Unsupported file type");
  });
});

// ═══════════════════════════════════════════════════════
// QUESTION TYPES CONSTANT
// ═══════════════════════════════════════════════════════
describe("QUESTION_TYPES constant", () => {
  it("should have exactly 3 types", () => {
    expect(QUESTION_TYPES).toHaveLength(3);
  });

  it("should include all supported types", () => {
    expect(QUESTION_TYPES).toContain("multiple_choice");
    expect(QUESTION_TYPES).toContain("true_false");
    expect(QUESTION_TYPES).toContain("short_answer");
  });
});
