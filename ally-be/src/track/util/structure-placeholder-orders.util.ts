interface PlaceholderInput {
  id?: string;
  items: { id?: string }[];
}

export interface PlaceholderOrders {
  sections: { id: string; order: number }[];
  items: { id: string; order: number }[];
}

/**
 * Negative orders to park existing sections and items on before a structure save writes the
 * real ones. `idx_track_sections_track_id_order` and `idx_track_items_section_id_order` are
 * unique and checked per statement, so rows written one at a time can briefly clash with a row
 * still holding its old value.
 *
 * Item placeholders count across the whole track, not per section: an item a trainer moved to
 * another section still sits in its old section while the placeholders are written, and a
 * per-section count could give it the same number as an item that stayed there (OPP-0697).
 */
export function placeholderOrders(
  sections: PlaceholderInput[],
): PlaceholderOrders {
  const sectionOrders = sections
    .filter((section): section is PlaceholderInput & { id: string } =>
      Boolean(section.id),
    )
    .map((section, index) => ({ id: section.id, order: -(index + 1) }));
  const itemOrders = sections
    .flatMap((section) => section.items)
    .filter((item): item is { id: string } => Boolean(item.id))
    .map((item, index) => ({ id: item.id, order: -(index + 1) }));
  return { sections: sectionOrders, items: itemOrders };
}
