import { DataSource } from 'typeorm';
import { SchemaCatalogService } from '../schema-catalog.service';

describe('SchemaCatalogService', () => {
  it('tells the planner what the words of a question mean in the data', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        table_name: 'scenarios',
        column_name: 'createdBy',
        data_type: 'integer',
        is_nullable: 'NO',
      },
    ]);
    const text = await new SchemaCatalogService({
      query,
    } as unknown as DataSource).render();
    // Looked for as 'COMPLETED', finished roleplays came back as 0.
    expect(text).toContain("Completed or finished = status 'ENDED'");
    expect(text).toMatch(/Stalled or stuck = .* more than 30 days ago/);
    expect(text).toContain('Organisations have no messaging consent setting');
    expect(text).toContain('TABLE scenarios');
    expect(text).toContain('"createdBy" integer NOT NULL');
  });
});
