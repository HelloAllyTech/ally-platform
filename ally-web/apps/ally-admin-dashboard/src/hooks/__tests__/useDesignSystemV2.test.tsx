import React from "react";

import { renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";

import { useDesignSystemV2 } from "../useDesignSystemV2";

const withFeatures = (features: string[]) => {
  const store = configureStore({ reducer: { user: () => ({ features }) } });
  return ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
};

describe("useDesignSystemV2", () => {
  it("is on only for someone who holds design_system_v2", () => {
    expect(
      renderHook(() => useDesignSystemV2(), { wrapper: withFeatures(["design_system_v2"]) }).result
        .current,
    ).toBe(true);
    expect(
      renderHook(() => useDesignSystemV2(), { wrapper: withFeatures(["product_hub"]) }).result
        .current,
    ).toBe(false);
  });

  it("is off when no features have loaded or there is no store", () => {
    expect(
      renderHook(() => useDesignSystemV2(), { wrapper: withFeatures([]) }).result.current,
    ).toBe(false);
    expect(renderHook(() => useDesignSystemV2()).result.current).toBe(false);
  });
});
