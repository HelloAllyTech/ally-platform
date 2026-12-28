import { baseAPI } from "./baseApi";

/** FX21 (TA-9): every assistants switch and its state here (GET /v1/staff/switches). */
export interface SwitchState {
  name: string;
  group: string;
  off: string;
  how: "server" | "db";
  defaultOn: boolean;
  whyOff?: string;
  note?: string;
  on: boolean;
}

export interface SwitchGroupView {
  group: string;
  title: string;
  switches: SwitchState[];
}

const switchStatesAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getSwitchStates: builder.query<SwitchGroupView[], void>({
      query: () => ({ url: "/v1/staff/switches" }),
    }),
  }),
});

export const { useGetSwitchStatesQuery } = switchStatesAPI;
