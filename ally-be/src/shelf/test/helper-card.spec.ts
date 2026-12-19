import {
  RecipeViewService,
  helperAddsS,
} from 'src/llm/router/recipe/recipe-view.service';
const ROUTER_OFF = {
  routerEnabled: false,
  jobsOn: new Set(),
  sendAllDirect: false,
};

const ON = {
  MESH_RECIPE_ENABLED: 'true',
  MESH_SHELF_ENABLED: 'true',
  MESH_HELPERS_ENABLED: 'true',
};

function service(recipe: Record<string, unknown>) {
  const query = jest.fn(async (sql: string) =>
    sql.includes('chatbot_reread_jobs')
      ? []
      : [{ recipe, model_choice: null, settings: {}, lists: [] }],
  );
  const ds = { query, manager: { query } } as never;
  const settings = { routing: async () => ROUTER_OFF } as never;
  const wallet = { pricePerReplyMicros: async () => 120 };
  const moduleRef = { get: () => wallet } as never;
  return new RecipeViewService(ds, settings, moduleRef);
}

describe('MESH5 helpers card (recipe view)', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('says how long each helper may add; the summariser adds nothing', () => {
    expect(helperAddsS('fact_check')).toBe(5);
    expect(helperAddsS('translate')).toBe(5);
    expect(helperAddsS('tone')).toBe(4);
    expect(helperAddsS('summarise')).toBe(0);
  });

  it('shows no helpers block while the helpers switch is off', async () => {
    Object.assign(process.env, { ...ON, MESH_HELPERS_ENABLED: 'false' });
    const view = await service({ helpers: ['tone'] }).view('b1', false);
    expect(view.helpers).toBeUndefined();
    expect(view.parts.some((p) => p.ref.startsWith('helpers:'))).toBe(false);
  });

  it('with the switch on, lists the four with wait and cost, and a model row for each one on', async () => {
    Object.assign(process.env, ON);
    const view = await service({ helpers: ['tone', 'summarise'] }).view(
      'b1',
      false,
    );
    expect(view.helpers?.on).toEqual(['tone', 'summarise']);
    expect(view.helpers?.options.map((o) => o.id)).toEqual([
      'fact_check',
      'translate',
      'tone',
      'summarise',
    ]);
    expect(view.parts.map((p) => p.ref)).toEqual(
      expect.arrayContaining(['helpers:tone', 'helpers:summarise']),
    );
    expect(view.parts.some((p) => p.ref === 'helpers:translate')).toBe(false);
  });
});
