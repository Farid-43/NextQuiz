// tests/image-media-utils.test.js
// Phase G: image upload validation helper coverage

const {
  verifyMagicBytes,
  getImageDimensions,
  getExtensionFromMime,
  generateFilename,
} = require("../src/routes/media");

describe("Media Validation Utilities", () => {
  it("accepts valid PNG magic bytes", () => {
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47,
      0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d,
    ]);

    expect(verifyMagicBytes(pngBuffer, "image/png")).toBe(true);
  });

  it("rejects dangerous executable signatures", () => {
    const exeLikeBuffer = Buffer.from([
      0x4d, 0x5a, 0x90, 0x00,
      0x03, 0x00, 0x00, 0x00,
      0x04, 0x00, 0x00, 0x00,
    ]);

    expect(verifyMagicBytes(exeLikeBuffer, "image/jpeg")).toBe(false);
  });

  it("extracts dimensions from PNG image header", () => {
    const buffer = Buffer.alloc(24, 0);

    // PNG signature
    buffer[0] = 0x89;
    buffer[1] = 0x50;
    buffer[2] = 0x4e;
    buffer[3] = 0x47;
    buffer[4] = 0x0d;
    buffer[5] = 0x0a;
    buffer[6] = 0x1a;
    buffer[7] = 0x0a;

    // IHDR width/height
    buffer.writeUInt32BE(640, 16);
    buffer.writeUInt32BE(480, 20);

    expect(getImageDimensions(buffer, "image/png")).toEqual({
      width: 640,
      height: 480,
    });
  });

  it("maps MIME type to expected extension", () => {
    expect(getExtensionFromMime("image/jpeg")).toBe("jpg");
    expect(getExtensionFromMime("image/png")).toBe("png");
    expect(getExtensionFromMime("image/gif")).toBe("gif");
    expect(getExtensionFromMime("image/webp")).toBe("webp");
  });

  it("generates safe question image filenames", () => {
    const name = generateFilename("PNG");

    expect(name.startsWith("question_")).toBe(true);
    expect(name.endsWith(".png")).toBe(true);
  });
});
