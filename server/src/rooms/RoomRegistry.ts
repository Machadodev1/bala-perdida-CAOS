const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

class RoomRegistryManager {
  private codeToRoomId = new Map<string, string>();

  public generateUniqueCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = "";
      for (let i = 0; i < 4; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!this.codeToRoomId.has(code)) {
        return code;
      }
    }
    return Math.random().toString(36).substring(2, 6).toUpperCase();
  }

  public register(code: string, roomId: string): void {
    this.codeToRoomId.set(code.toUpperCase(), roomId);
  }

  public unregister(code: string): void {
    this.codeToRoomId.delete(code.toUpperCase());
  }

  public resolve(code: string): string | undefined {
    return this.codeToRoomId.get(code.trim().toUpperCase());
  }
}

export const roomRegistry = new RoomRegistryManager();
