import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
  error: vi.fn(),
}));
vi.mock("axios", () => ({ default: { put: mocks.put } }));
vi.mock("sonner", () => ({ toast: { error: mocks.error } }));

import { useImageUpload } from "../useImageUpload";

// jsdom never loads images, so a stand-in reports the size the test wants.
let size = { width: 100, height: 100 };
class FakeImage {
  width = 0;
  height = 0;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_v: string) {
    this.width = size.width;
    this.height = size.height;
    queueMicrotask(() => this.onload?.());
  }
}

const file = (type = "image/png", bytes = 10) =>
  new File([new Uint8Array(bytes)], "me.png", { type });

const setup = (extra: Partial<Parameters<typeof useImageUpload>[0]> = {}) => {
  const formMethods = { setValue: vi.fn() } as any;
  const onUpload = vi.fn().mockResolvedValue({
    data: { presignedUrl: "https://s3/put", profileImageUrl: "https://cdn/me.png" },
  });
  const onFailed = vi.fn();
  // Stable between renders, as a record from the store is: a new object would reset the preview.
  const details = { profileImageUrl: "https://cdn/old.png" };
  const hook = renderHook(() =>
    useImageUpload({
      formMethods,
      uploadId: "profileImageUrl",
      onUpload,
      details,
      onFailed,
      ...extra,
    }),
  );
  return { ...hook, formMethods, onUpload, onFailed };
};

beforeEach(() => {
  size = { width: 100, height: 100 };
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() });
  mocks.put.mockResolvedValue({ status: 200 });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useImageUpload", () => {
  it("starts from the picture already on the record", () => {
    expect(setup().result.current.previewUrl).toBe("https://cdn/old.png");
  });

  it("turns down anything that is not a JPEG or PNG", () => {
    const { result, onUpload } = setup();
    act(() => result.current.pick(file("image/gif")));
    expect(mocks.error).toHaveBeenCalledWith("File must be JPEG or PNG.");
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("turns down a picture that is not square", async () => {
    size = { width: 200, height: 100 };
    const { result, onFailed, onUpload } = setup();
    act(() => result.current.pick(file()));
    await waitFor(() => expect(onFailed).toHaveBeenCalled());
    expect(mocks.error).toHaveBeenCalledWith(
      "Please upload an image with the correct aspect ratio",
    );
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("turns down a file over 2MB", async () => {
    const { result, onFailed } = setup();
    act(() => result.current.pick(file("image/png", 2 * 1024 * 1024 + 1)));
    await waitFor(() => expect(onFailed).toHaveBeenCalled());
    expect(mocks.error).toHaveBeenCalledWith("File must be under 2MB.");
  });

  it("sends a good file to the presigned address and tells the form", async () => {
    const { result, formMethods, onUpload } = setup();
    act(() => result.current.pick(file()));
    await waitFor(() => expect(result.current.previewUrl).toBe("https://cdn/me.png"));
    expect(onUpload).toHaveBeenCalledWith({
      fileName: "me.png",
      fileSize: 10,
      contentType: "image/png",
    });
    expect(mocks.put).toHaveBeenCalledWith("https://s3/put", expect.any(File), {
      headers: { "Content-Type": "image/png" },
    });
    expect(formMethods.setValue).toHaveBeenCalledWith("profileImageUrl", "https://cdn/me.png", {
      shouldDirty: true,
    });
  });

  it("reports a failed upload", async () => {
    mocks.put.mockRejectedValue(new Error("boom"));
    const { result } = setup();
    act(() => result.current.pick(file()));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Failed to upload image"));
  });

  it("removes the picture and clears the form field", () => {
    const { result, formMethods } = setup();
    act(() => result.current.remove());
    expect(result.current.previewUrl).toBe("");
    expect(formMethods.setValue).toHaveBeenCalledWith("profileImageUrl", null, {
      shouldDirty: true,
    });
  });
});
