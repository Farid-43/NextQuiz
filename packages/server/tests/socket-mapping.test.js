const { getSocketByUserId, userToSocket } = require("../src/sockets");

describe("Socket user mapping", () => {
  beforeEach(() => {
    userToSocket.clear();
  });

  it("resolves socket by numeric or string user id", () => {
    userToSocket.set("42", "socket-abc");

    expect(getSocketByUserId(42)).toBe("socket-abc");
    expect(getSocketByUserId("42")).toBe("socket-abc");
  });

  it("returns null when user is not connected", () => {
    expect(getSocketByUserId(999)).toBeNull();
  });
});
