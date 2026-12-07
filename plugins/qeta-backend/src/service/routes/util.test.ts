import { mockServices } from '@backstage/backend-test-utils';
import { extractMetadata } from './util';

const htmlResponse = (body: BodyInit, contentType: string) =>
  new Response(body, { status: 200, headers: { 'content-type': contentType } });

const iconResponse = () =>
  new Response(new Uint8Array([1, 2, 3]), {
    status: 200,
    headers: { 'content-type': 'image/png' },
  });

describe('extractMetadata', () => {
  const logger = mockServices.logger.mock();
  let fetchMock: jest.SpyInstance;

  // Serves `pages` by URL; anything else is treated as an image request.
  const mockFetch = (pages: Record<string, () => Response>) => {
    fetchMock = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : input.toString();
        const page = pages[url];
        return page ? page() : iconResponse();
      });
  };

  afterEach(() => {
    fetchMock?.mockRestore();
  });

  it('resolves relative image and favicon URLs against the page', async () => {
    mockFetch({
      'https://example.com/docs/page': () =>
        htmlResponse(
          `<html><head>
            <title>Docs page</title>
            <meta property="og:description" content="About the docs">
            <meta property="og:image" content="/images/og.png">
            <link rel="icon" href="//cdn.example.net/icon.png">
          </head><body></body></html>`,
          'text/html; charset=utf-8',
        ),
      // No /favicon.ico, so the declared icon is used.
      'https://example.com/favicon.ico': () =>
        new Response('', { status: 404 }),
    });

    const metadata = await extractMetadata(
      new URL('https://example.com/docs/page'),
      logger,
    );

    expect(metadata).toEqual({
      title: 'Docs page',
      content: 'About the docs',
      image: 'https://example.com/images/og.png',
      favicon: 'data:image/png;base64,AQID',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://cdn.example.net/icon.png',
      expect.anything(),
    );
  });

  it('decodes pages that are not UTF-8', async () => {
    // "価格.com" encoded as Shift_JIS
    const body = new Uint8Array([
      ...Buffer.from('<html><head><meta charset="Shift_JIS"><title>'),
      0x89,
      0xbf,
      0x8a,
      0x69,
      ...Buffer.from('.com</title></head></html>'),
    ]);
    mockFetch({
      'https://example.jp/': () => htmlResponse(body, 'text/html'),
    });

    const metadata = await extractMetadata(
      new URL('https://example.jp/'),
      logger,
    );

    expect(metadata.title).toBe('価格.com');
  });

  it('falls back to <title> when og:title is blank', async () => {
    mockFetch({
      'https://example.org/': () =>
        htmlResponse(
          `<html><head>
            <title>
              The Example Project
            </title>
            <meta property="og:title" content="  ">
          </head></html>`,
          'text/html',
        ),
    });

    const metadata = await extractMetadata(
      new URL('https://example.org/'),
      logger,
    );

    expect(metadata.title).toBe('The Example Project');
  });

  it('allows intranet hosts', async () => {
    mockFetch({
      'http://10.0.0.5/wiki': () =>
        htmlResponse('<title>Team wiki</title>', 'text/html'),
    });

    const metadata = await extractMetadata(
      new URL('http://10.0.0.5/wiki'),
      logger,
    );

    expect(metadata.title).toBe('Team wiki');
  });

  it('returns empty metadata for error responses', async () => {
    mockFetch({
      'https://example.com/missing': () =>
        new Response('<title>Not found</title>', {
          status: 404,
          headers: { 'content-type': 'text/html' },
        }),
    });

    const metadata = await extractMetadata(
      new URL('https://example.com/missing'),
      logger,
    );

    expect(metadata).toEqual({});
  });
});
