import axios from 'axios';
import { GupshupWhatsAppProvider } from '../gupshup-whatsapp.provider';
import { MetaWhatsAppProvider } from '../meta-whatsapp.provider';
import {
  WaNumberCredentials,
  whatsappMediaProblem,
  WhatsAppMedia,
} from '../../type/whatsapp-provider.interface';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const APP = '07c7c72d-20e3-4ff9-a5a1-000000000001';
const BASE = 'https://partner.gupshup.io';
const gupshup: WaNumberCredentials = {
  provider: 'gupshup',
  appId: APP,
  accessToken: 'sk_fakeapptoken0000000000000000001',
  phoneNumberId: '105523045970845',
  businessAccountId: '116676371511027',
};
const metaCreds: WaNumberCredentials = {
  phoneNumberId: '106540352242922',
  accessToken: 'EAA-test',
  businessAccountId: '102290129340398',
};

/** MM1: what the media library sends, after converting (MP4, M4A, JPEG, PDF). */
const SENDS: [string, WhatsAppMedia, Record<string, unknown>][] = [
  [
    'a photo with its caption',
    {
      kind: 'image',
      link: 'https://s3.example/assistant-media/b/m/main.jpg?sig=1',
      mimeType: 'image/jpeg',
      sizeBytes: 412_000,
      caption: 'The entrance is on the lane behind Lakeview Pharmacy.',
    },
    {
      type: 'image',
      image: {
        link: 'https://s3.example/assistant-media/b/m/main.jpg?sig=1',
        caption: 'The entrance is on the lane behind Lakeview Pharmacy.',
      },
    },
  ],
  [
    'a video with its caption',
    {
      kind: 'video',
      link: 'https://s3.example/assistant-media/b/m/main.mp4?sig=1',
      mimeType: 'video/mp4',
      sizeBytes: 11_800_000,
      caption: 'Two minutes on what to expect, and what to bring.',
    },
    {
      type: 'video',
      video: {
        link: 'https://s3.example/assistant-media/b/m/main.mp4?sig=1',
        caption: 'Two minutes on what to expect, and what to bring.',
      },
    },
  ],
  [
    'a recording, never with a caption',
    {
      kind: 'audio',
      link: 'https://s3.example/assistant-media/b/m/main.m4a?sig=1',
      mimeType: 'audio/mp4',
      sizeBytes: 1_100_000,
    },
    {
      type: 'audio',
      audio: { link: 'https://s3.example/assistant-media/b/m/main.m4a?sig=1' },
    },
  ],
  [
    'a PDF with its file name',
    {
      kind: 'document',
      link: 'https://s3.example/assistant-media/b/m/main.pdf?sig=1',
      mimeType: 'application/pdf',
      sizeBytes: 240_000,
      filename: 'Fees and timings.pdf',
    },
    {
      type: 'document',
      document: {
        link: 'https://s3.example/assistant-media/b/m/main.pdf?sig=1',
        filename: 'Fees and timings.pdf',
      },
    },
  ],
];

describe('MM1 library media on both WhatsApp routes', () => {
  const config = {
    whatsapp: { graphApiVersion: 'v25.0' },
    gupshup: { baseUrl: BASE },
  } as never;
  const meta = new MetaWhatsAppProvider(config);
  const provider = new GupshupWhatsAppProvider(config, meta);

  beforeEach(() => {
    jest.resetAllMocks();
    mockedAxios.post.mockResolvedValue({
      data: { messages: [{ id: 'wamid.m' }] },
    });
  });

  it.each(SENDS)(
    '%s: native on Meta, byte for byte the same on Gupshup',
    async (_n, media, expected) => {
      await meta.sendMedia('919876543210', media, metaCreds);
      const metaBody = mockedAxios.post.mock.calls[0][1];
      expect(metaBody).toEqual({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '919876543210',
        ...expected,
      });
      mockedAxios.post.mockResolvedValueOnce({
        data: { messages: [{ id: 'gs.m' }] },
      });
      await provider.sendMedia('919876543210', media, gupshup);
      const [url, body] = mockedAxios.post.mock.calls[1];
      expect(url).toBe(`${BASE}/partner/app/${APP}/v3/message`);
      expect(JSON.stringify(body)).toBe(JSON.stringify(metaBody));
    },
  );

  it.each<[string, WhatsAppMedia, RegExp]>([
    [
      'a video over 16 MB',
      {
        kind: 'video',
        link: 'https://x/v.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 17 * 1024 * 1024,
      },
      /size/,
    ],
    [
      'a recording over 16 MB',
      {
        kind: 'audio',
        link: 'https://x/a.m4a',
        mimeType: 'audio/mp4',
        sizeBytes: 17 * 1024 * 1024,
      },
      /size/,
    ],
    [
      'a video in a type WhatsApp refuses',
      {
        kind: 'video',
        link: 'https://x/v.mov',
        mimeType: 'video/quicktime',
        sizeBytes: 1000,
      },
      /type/,
    ],
    [
      'a recording with a caption',
      {
        kind: 'audio',
        link: 'https://x/a.m4a',
        mimeType: 'audio/mp4',
        sizeBytes: 1000,
        caption: 'Hi',
      },
      /caption/,
    ],
  ])('refuses %s before sending', (_n, media, reason) => {
    expect(whatsappMediaProblem(media)).toMatch(reason);
  });
});
