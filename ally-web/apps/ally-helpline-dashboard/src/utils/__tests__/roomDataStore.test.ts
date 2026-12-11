import { afterEach, describe, expect, it, vi } from "vitest";

import { LOCAL_STORAGE_KEYS } from "@constants";

import { clearRoomData, readRoomDataString, saveRoomData } from "../roomDataStore";

vi.mock("@ally-ui-mono/ui-shared", () => ({ logger: { error: vi.fn() } }));

describe("roomDataStore", () => {
  afterEach(() => {
    clearRoomData();
    vi.restoreAllMocks();
  });

  it("keeps the roleplay in memory and in browser storage", () => {
    saveRoomData({ roomId: 1 });
    expect(readRoomDataString()).toBe('{"roomId":1}');
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.ROOM_DATA)).toBe('{"roomId":1}');
  });

  it("survives a full browser storage, and drops the stale stored copy", () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ROOM_DATA, '{"roomId":"old"}');
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => saveRoomData({ roomId: 2 })).not.toThrow();
    expect(readRoomDataString()).toBe('{"roomId":2}');
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.ROOM_DATA)).toBeNull();
  });

  it("falls back to browser storage after a reload (nothing in memory)", () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ROOM_DATA, '{"roomId":3}');
    expect(readRoomDataString()).toBe('{"roomId":3}');
  });

  it("clears both copies", () => {
    saveRoomData({ roomId: 4 });
    clearRoomData();
    expect(readRoomDataString()).toBeNull();
  });
});
