/**
 * A session mock's one-card writes, through its own `patchMetadata`: `keepConfirmation` patches
 * `{ confirmations: { [id]: card } }` on top of what the mock holds, `dropConfirmation` the map
 * without that card. The repository does each in one statement (FX15 F8).
 */
export const withConfirmationWrites = <
  T extends (id: string, patch: Record<string, any>) => any,
>(
  patchMetadata: T,
  held: () => Record<string, any> = () => ({}),
) => ({
  patchMetadata,
  keepConfirmation: jest.fn(async (id: string, card: { id: string }) =>
    patchMetadata(id, { confirmations: { ...held(), [card.id]: card } }),
  ),
  dropConfirmation: jest.fn(async (id: string, confirmationId: string) => {
    const rest = { ...held() };
    delete rest[confirmationId];
    return patchMetadata(id, { confirmations: rest });
  }),
});
