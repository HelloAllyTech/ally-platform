/** FX2 R5: what `PATCH v1/chatbots/:id` says when it is asked to change the live instructions. */
export const CHATBOT_UPDATE_ERROR = {
  USE_WORKING_COPY: 'use_working_copy',
} as const;

export const CHATBOT_UPDATE_COPY = {
  useWorkingCopy:
    "Instructions and tone are changed on the assistant's page, where they're checked before customers see them.",
} as const;
