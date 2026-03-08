// packages/server/src/services/import.js
// Question Import Service - Step 7
// Handles parsing CSV and Excel files for question import

const { parse } = require("csv-parse/sync");
const XLSX = require("xlsx");

/**
 * Supported question types
 */
const QUESTION_TYPES = ["multiple_choice", "true_false", "short_answer"];

/**
 * Parse CSV file buffer into question objects
 * @param {Buffer} fileBuffer - The CSV file buffer
 * @returns {Array} Array of parsed question objects
 */
function parseCSV(fileBuffer) {
  const content = fileBuffer.toString("utf-8");
  
  // Parse CSV with header row
  const records = parse(content, {
    columns: true, // Use first row as headers
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true, // Allow varying column counts
  });
  
  return records.map((row, index) => normalizeQuestionRow(row, index + 2)); // +2 for 1-indexed + header row
}

/**
 * Parse Excel file buffer into question objects
 * @param {Buffer} fileBuffer - The Excel file buffer
 * @returns {Array} Array of parsed question objects
 */
function parseExcel(fileBuffer) {
  const workbook = XLSX.read(fileBuffer, { type: "buffer" });
  
  // Get the first sheet
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error("Excel file has no sheets");
  }
  
  const sheet = workbook.Sheets[sheetName];
  
  // Convert to JSON (first row as headers)
  const records = XLSX.utils.sheet_to_json(sheet, {
    defval: "", // Default value for empty cells
  });
  
  return records.map((row, index) => normalizeQuestionRow(row, index + 2)); // +2 for 1-indexed + header row
}

/**
 * Normalize a question row from CSV/Excel into a standard format
 * Handles various column naming conventions
 * @param {Object} row - The raw row data
 * @param {number} rowNumber - The row number for error messages
 * @returns {Object} Normalized question object
 */
function normalizeQuestionRow(row, rowNumber) {
  // Normalize column names (lowercase, trim, remove special chars)
  const normalized = {};
  for (const [key, value] of Object.entries(row)) {
    const normalizedKey = key.toLowerCase().trim().replace(/[^a-z0-9_]/g, "_");
    normalized[normalizedKey] = value;
  }
  
  // Extract question text (try various column names)
  const questionText = 
    normalized.question || 
    normalized.question_text || 
    normalized.text || 
    normalized.q || 
    "";
  
  // Extract question type
  let type = (
    normalized.type || 
    normalized.question_type || 
    "multiple_choice"
  ).toLowerCase().trim();
  
  // Normalize type aliases
  if (type === "mc" || type === "multiple" || type === "choice") {
    type = "multiple_choice";
  } else if (type === "tf" || type === "true/false" || type === "truefalse") {
    type = "true_false";
  } else if (type === "short" || type === "text" || type === "open") {
    type = "short_answer";
  }
  
  // Extract options for multiple choice
  const options = [];
  
  // Try option_a, option_b, etc.
  const optionKeys = ["a", "b", "c", "d", "e", "f"];
  for (const letter of optionKeys) {
    const optionValue = 
      normalized[`option_${letter}`] || 
      normalized[`opt_${letter}`] || 
      normalized[letter] || 
      "";
    if (optionValue) {
      options.push({ label: letter.toUpperCase(), text: String(optionValue).trim() });
    }
  }
  
  // Also try numbered options (option_1, option_2, etc.)
  if (options.length === 0) {
    for (let i = 1; i <= 6; i++) {
      const optionValue = normalized[`option_${i}`] || normalized[`opt_${i}`] || "";
      if (optionValue) {
        options.push({ label: String(i), text: String(optionValue).trim() });
      }
    }
  }
  
  // Extract correct answer
  let correctAnswer = 
    normalized.correct_answer || 
    normalized.correct || 
    normalized.answer || 
    normalized.key || 
    "";
  correctAnswer = String(correctAnswer).trim();
  
  // Normalize correct answer for true/false
  if (type === "true_false") {
    const lowerAnswer = correctAnswer.toLowerCase();
    if (lowerAnswer === "t" || lowerAnswer === "1" || lowerAnswer === "yes") {
      correctAnswer = "true";
    } else if (lowerAnswer === "f" || lowerAnswer === "0" || lowerAnswer === "no") {
      correctAnswer = "false";
    }
  }
  
  // Extract time limit (null = no timer)
  const rawTimeLimit = normalized.time_limit || normalized.time || normalized.seconds || "";
  let timeLimit = null;
  if (rawTimeLimit !== "") {
    const parsed = parseInt(rawTimeLimit);
    if (!isNaN(parsed) && parsed > 0) {
      timeLimit = Math.min(Math.max(parsed, 5), 300);
    }
  }
  
  // Extract points (default 1)
  let points = parseInt(
    normalized.points || 
    normalized.score || 
    normalized.marks || 
    "1"
  );
  if (isNaN(points) || points < 1) points = 1;
  if (points > 100) points = 100;
  
  return {
    rowNumber,
    question: String(questionText).trim(),
    type,
    options,
    correct_answer: correctAnswer,
    time_limit: timeLimit,
    points,
  };
}

/**
 * Validate an array of parsed questions
 * @param {Array} questions - Array of parsed question objects
 * @returns {Object} { valid: [], invalid: [] }
 */
function validateQuestions(questions) {
  const valid = [];
  const invalid = [];
  
  for (const q of questions) {
    const errors = [];
    
    // Required: question text
    if (!q.question || q.question.length < 3) {
      errors.push("Question text is required (min 3 characters)");
    }
    
    // Validate type
    if (!QUESTION_TYPES.includes(q.type)) {
      errors.push(`Invalid type "${q.type}". Must be: ${QUESTION_TYPES.join(", ")}`);
    }
    
    // Validate based on type
    if (q.type === "multiple_choice") {
      // Must have at least 2 options
      if (q.options.length < 2) {
        errors.push("Multiple choice questions must have at least 2 options");
      }
      
      // Correct answer must be a valid option label
      if (q.options.length > 0) {
        const validLabels = q.options.map(o => o.label.toUpperCase());
        const answerLabel = q.correct_answer.toUpperCase();
        if (!validLabels.includes(answerLabel)) {
          errors.push(`Correct answer "${q.correct_answer}" doesn't match options: ${validLabels.join(", ")}`);
        }
      }
    } else if (q.type === "true_false") {
      // Correct answer must be true or false
      const lowerAnswer = q.correct_answer.toLowerCase();
      if (lowerAnswer !== "true" && lowerAnswer !== "false") {
        errors.push(`True/false answer must be "true" or "false", got "${q.correct_answer}"`);
      }
    } else if (q.type === "short_answer") {
      // Must have a correct answer
      if (!q.correct_answer) {
        errors.push("Short answer questions must have a correct answer");
      }
    }
    
    if (errors.length > 0) {
      invalid.push({
        rowNumber: q.rowNumber,
        question: q.question?.substring(0, 50) || "(empty)",
        errors,
      });
    } else {
      valid.push(q);
    }
  }
  
  return { valid, invalid };
}

/**
 * Detect file type from filename or buffer
 * @param {string} filename - Original filename
 * @returns {string} 'csv' | 'excel' | 'unknown'
 */
function detectFileType(filename) {
  const ext = filename.toLowerCase().split(".").pop();
  if (ext === "csv") return "csv";
  if (ext === "xlsx" || ext === "xls") return "excel";
  return "unknown";
}

/**
 * Parse questions from a file buffer
 * @param {Buffer} fileBuffer - The file buffer
 * @param {string} filename - Original filename
 * @returns {Object} { questions: [], fileType: string }
 */
function parseQuestionsFromFile(fileBuffer, filename) {
  const fileType = detectFileType(filename);
  
  if (fileType === "unknown") {
    throw new Error(`Unsupported file type. Please upload .csv, .xlsx, or .xls files`);
  }
  
  let questions;
  if (fileType === "csv") {
    questions = parseCSV(fileBuffer);
  } else {
    questions = parseExcel(fileBuffer);
  }
  
  return { questions, fileType };
}

/**
 * Generate a sample CSV template
 * @returns {string} CSV template content
 */
function generateCSVTemplate() {
  const headers = [
    "question",
    "type",
    "option_a",
    "option_b", 
    "option_c",
    "option_d",
    "correct_answer",
    "time_limit",
    "points"
  ];
  
  const examples = [
    [
      "What is 2 + 2?",
      "multiple_choice",
      "3",
      "4",
      "5",
      "6",
      "B",
      "30",
      "10"
    ],
    [
      "The Earth is flat.",
      "true_false",
      "",
      "",
      "",
      "",
      "false",
      "15",
      "5"
    ],
    [
      "What is H2O commonly known as?",
      "short_answer",
      "",
      "",
      "",
      "",
      "water",
      "30",
      "10"
    ]
  ];
  
  const rows = [headers, ...examples];
  return rows.map(row => row.map(cell => `"${cell}"`).join(",")).join("\n");
}

module.exports = {
  parseCSV,
  parseExcel,
  validateQuestions,
  detectFileType,
  parseQuestionsFromFile,
  generateCSVTemplate,
  QUESTION_TYPES,
};
