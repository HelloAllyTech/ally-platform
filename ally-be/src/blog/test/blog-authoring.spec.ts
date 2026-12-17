import { BlogStatus } from '../enum/blog-status.enum';
import { BlogAuthoringToolsService } from '../service/blog-authoring-tools.service';
import {
  blogAuthoringGuide,
  findBodyIssues,
} from '../util/blog-authoring-guide.util';

const post = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  title: 'T',
  slug: 't',
  tldr: null,
  body: '<p>x</p>',
  tags: [],
  coverColor: '#8B9A6D',
  authorName: null,
  headerImageUrl: null,
  status: BlogStatus.DRAFT,
  publishedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('blog body issues', () => {
  it('is clean for allowed markup with alt text', () => {
    expect(
      findBodyIssues(
        '<h2>A</h2><p>b <a href="https://x.y">c</a></p><img src="https://x.y/a.png" alt="A chart"><p><em>Caption</em></p>',
      ),
    ).toEqual([]);
  });

  it('names what the blog would strip, so the agent can fix it', () => {
    const problems = findBodyIssues(
      '<div class="x" style="color:red"><span>a</span></div><img src="data:image/png;base64,AAA"><h1>T</h1>',
    ).map((i) => i.problem);
    expect(problems.join(' | ')).toMatch(/<div>, <span>/);
    expect(problems.join(' | ')).toMatch(/data: URL/);
    expect(problems.join(' | ')).toMatch(/style, class/);
    expect(problems.join(' | ')).toMatch(/alt text/);
    expect(problems.join(' | ')).toMatch(/<h1>/);
  });

  it('lists existing tags in the guide', () => {
    const guide = blogAuthoringGuide(['release', 'product']);
    expect(guide.fields.tags).toContain('release, product');
    expect(guide.what).toMatch(/cannot publish/);
  });
});

describe('BlogAuthoringToolsService', () => {
  const make = (existing = post()) => {
    const prompts = { getPromptByCode: jest.fn(async () => '# Skill text') };
    const review = {
      listSuggestions: jest.fn(async () => [{ id: 's1', comment: 'Shorter' }]),
    };
    const dataSource = {
      query: jest.fn(async () => [{ email: 'gopi@helloally.ai' }]),
    };
    const blogs = {
      create: jest.fn(async (dto: any) => post({ ...dto, status: dto.status })),
      update: jest.fn(async (_id: string, dto: any) => post({ ...dto })),
      getById: jest.fn(async () => existing),
      getBlogs: jest.fn(async () => ({ blogs: [post()], count: 1 })),
      getPublishedTags: jest.fn(async () => ({
        tags: [{ tag: 'release', count: 2 }],
      })),
      createImageUploadUrl: jest.fn(async () => ({
        presignedUrl: 'https://s3/put',
        imageUrl: 'https://cdn/blog/a.png',
      })),
    };
    return {
      blogs,
      prompts,
      svc: new BlogAuthoringToolsService(
        blogs as any,
        prompts as any,
        review as any,
        dataSource as any,
      ),
      review,
      dataSource,
    };
  };

  it('always creates a draft, even when asked to publish', async () => {
    const { blogs, svc } = make();
    await svc.call(
      'create_draft',
      { title: 'Hello', status: 'PUBLISHED', tags: ['Release', ' release '] },
      7,
    );
    expect(blogs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Hello',
        status: BlogStatus.DRAFT,
        tags: ['release'],
      }),
    );
  });

  it('keeps the exact casing of tags already in use and drops duplicates', async () => {
    const { blogs, svc } = make();
    blogs.getPublishedTags.mockResolvedValue({
      tags: [
        { tag: 'AI', count: 3 },
        { tag: 'Product Updates', count: 2 },
      ],
    } as any);
    await svc.call(
      'create_draft',
      { title: 'Hello', tags: ['ai', 'AI', 'product updates', 'New Thing'] },
      7,
    );
    expect(blogs.create).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['AI', 'Product Updates', 'New Thing'] }),
    );
  });

  it('returns issues with the draft so they can be fixed', async () => {
    const { svc } = make();
    const result: any = await svc.call(
      'create_draft',
      { title: 'Hello', body: '<div>x</div>' },
      7,
    );
    expect(result.issues).toHaveLength(1);
    expect(result.next).toMatch(/Fix the issues/);
  });

  it('refuses to edit a published post', async () => {
    const { blogs, svc } = make(post({ status: BlogStatus.PUBLISHED }));
    await expect(
      svc.call('update_draft', { id: 'p1', title: 'New' }, 7),
    ).rejects.toThrow(/published/);
    expect(blogs.update).not.toHaveBeenCalled();
  });

  it('never changes the status when updating a draft', async () => {
    const { blogs, svc } = make();
    await svc.call(
      'update_draft',
      { id: 'p1', title: 'New', status: 'PUBLISHED' },
      7,
    );
    const dto = blogs.update.mock.calls[0][1];
    expect(dto.title).toBe('New');
    expect('status' in dto).toBe(false);
  });

  it('serves the live skill from the Skills Store with the guide', async () => {
    const { svc, prompts } = make();
    const guide: any = await svc.call('blog_guide', {}, 7);
    expect(prompts.getPromptByCode).toHaveBeenCalledWith(
      'blog_authoring_skill',
    );
    expect(guide.skill).toBe('# Skill text');
    expect(guide.body.allowedTags).toContain('img');
  });

  it('says so when the skill cannot be loaded', async () => {
    const { svc, prompts } = make();
    prompts.getPromptByCode.mockResolvedValueOnce(null as any);
    const guide: any = await svc.call('blog_guide', {}, 7);
    expect(guide.skill).toMatch(/could not be loaded/);
  });

  it('defaults the byline email to the key owner, and an explicit one wins', async () => {
    const { blogs, svc } = make();
    await svc.call('create_draft', { title: 'A' }, 7);
    expect(blogs.create.mock.calls[0][0].authorEmail).toBe('gopi@helloally.ai');
    await svc.call(
      'create_draft',
      { title: 'B', authorEmail: 'jane@helloally.ai' },
      7,
    );
    expect(blogs.create.mock.calls[1][0].authorEmail).toBe('jane@helloally.ai');
    await expect(
      svc.call('create_draft', { title: 'C', authorEmail: 'nope' }, 7),
    ).rejects.toThrow(/authorEmail/);
  });

  it('lists the suggestions on a draft for the agent to apply', async () => {
    const { svc, review } = make();
    const out: any = await svc.call('list_suggestions', { id: 'p1' }, 7);
    expect(review.listSuggestions).toHaveBeenCalledWith('p1');
    expect(out[0].comment).toBe('Shorter');
  });

  it('serves each pass skill from the Skills Store', async () => {
    const { svc, prompts } = make();
    for (const [pass, code] of [
      ['research', 'blog_research_skill'],
      ['compose', 'blog_compose_skill'],
      ['review', 'blog_review_skill'],
    ]) {
      const out: any = await svc.call('blog_guide', { pass }, 7);
      expect(prompts.getPromptByCode).toHaveBeenLastCalledWith(code);
      expect(out.pass).toBe(pass);
      expect(out.skill).toBe('# Skill text');
    }
    const overview: any = await svc.call('blog_guide', {}, 7);
    expect(overview.pass).toBe('overview');
    expect(overview.passes).toEqual(['research', 'compose', 'review']);
    await expect(svc.call('blog_guide', { pass: 'nope' }, 7)).rejects.toThrow(
      /pass must be/,
    );
  });

  it('check_draft reports style and markup problems on a saved post', async () => {
    const { svc } = make(
      post({
        title: 'A fixed floor',
        body: '<h2>What went wrong first</h2><div>x</div>',
      }),
    );
    const out: any = await svc.call('check_draft', { id: 'p1' }, 7);
    expect(out.clean).toBe(false);
    expect(out.style.map((i: any) => i.kind)).toEqual(
      expect.arrayContaining(['retrospective_heading', 'internal_term']),
    );
    expect(out.markup.length).toBeGreaterThan(0);
  });

  it('has no tool that publishes or deletes', () => {
    const names = make()
      .svc.definitions()
      .map((d) => d.name);
    expect(names).toEqual([
      'blog_guide',
      'check_draft',
      'list_posts',
      'get_post',
      'list_suggestions',
      'request_image_upload',
      'create_draft',
      'update_draft',
    ]);
    expect(names.join(' ')).not.toMatch(/publish|delete/);
  });

  it('checks inputs', async () => {
    const { svc } = make();
    await expect(svc.call('create_draft', {}, 7)).rejects.toThrow(/title/);
    await expect(
      svc.call('create_draft', { title: 'x', coverColor: 'red' }, 7),
    ).rejects.toThrow(/coverColor/);
    await expect(
      svc.call(
        'create_draft',
        { title: 'x', headerImageUrl: 'http://a/b.png' },
        7,
      ),
    ).rejects.toThrow(/https/);
    await expect(
      svc.call(
        'request_image_upload',
        { fileName: 'a.gif', contentType: 'image/gif', fileSize: 10 },
        7,
      ),
    ).rejects.toThrow(/contentType/);
  });

  it('hands out an upload URL, never takes image bytes', async () => {
    const { svc } = make();
    const result: any = await svc.call(
      'request_image_upload',
      { fileName: 'flow.svg', contentType: 'image/svg+xml', fileSize: 2048 },
      7,
    );
    expect(result.presignedUrl).toBe('https://s3/put');
    expect(result.imageUrl).toBe('https://cdn/blog/a.png');
  });
});
