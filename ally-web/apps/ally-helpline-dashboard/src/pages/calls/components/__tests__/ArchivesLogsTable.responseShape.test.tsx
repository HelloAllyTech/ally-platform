import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import callsSlice from "@reducer/callsReducer";

import { SessionUserGroup } from "../../constants";
import ArchivesLogsTable from "../ArchivesLogsTable";

// What the archive endpoint answers with is mocked per test; the point is that no shape of it
// (undefined, null, an object, a string, null rows) can make the table re-render for ever.
const mockCallLogs = vi.fn();

vi.mock("@api", () => ({
  useGetCallLogsQuery: () => mockCallLogs(),
  useGetAdminCallLogsQuery: () => mockCallLogs(),
}));

vi.mock("@ally-ui-mono/design-system", () => ({
  Spinner: () => <div data-testid="spinner" />,
}));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
  GenericTable: ({ data }: any) => (
    <div data-testid="generic-table" data-row-count={data?.length ?? 0} />
  ),
}));

vi.mock("@assets", () => {
  const Icon = () => <span />;
  return new Proxy(
    {},
    {
      get: (_target, prop) => (typeof prop === "string" && prop !== "then" ? Icon : undefined),
      has: () => true,
    },
  );
});

vi.mock("@components", () => ({
  Button: ({ children, ...rest }: any) => <button {...rest}>{children}</button>,
  Chip: () => <span />,
  TagGroup: () => <span />,
  FallbackUI: ({ mainMessage }: any) => <div data-testid="fallback">{mainMessage}</div>,
}));

vi.mock("../CallSummarySidebar", () => ({ default: () => <div /> }));
vi.mock("../useLogsFetchErrorToast", () => ({ useLogsFetchErrorToast: () => undefined }));

const renderTable = () => {
  const store = configureStore({
    reducer: { calls: callsSlice.reducer, user: () => ({ user: null }) },
  });
  return render(
    <Provider store={store}>
      <ArchivesLogsTable
        sessionType={"CALL" as any}
        refreshKey={0}
        sessionUserGroup={SessionUserGroup.MY_LOGS}
      />
    </Provider>,
  );
};

const query = (data: unknown) => ({
  data,
  isLoading: false,
  isFetching: false,
  isError: false,
  error: undefined,
  refetch: vi.fn(),
});

describe("ArchivesLogsTable response shapes", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
    vi.clearAllMocks();
  });

  const odd: [string, unknown][] = [
    ["no data", undefined],
    ["null", null],
    ["an empty object", {}],
    ["data that is null", { data: null, count: 0 }],
    ["data that is an object", { data: { rows: [] }, count: "3" }],
    ["data that is a string", { data: "oops", count: null }],
    ["rows that are null", { data: [null, undefined], count: 2 }],
  ];

  it.each(odd)("renders without looping for %s", (_name, data) => {
    mockCallLogs.mockReturnValue(query(data));
    renderTable();

    const loops = errorSpy.mock.calls.filter(args =>
      String(args[0]).includes("Maximum update depth"),
    );
    expect(loops).toHaveLength(0);
    expect(screen.queryByTestId("spinner")).not.toBeInTheDocument();
  });
});
