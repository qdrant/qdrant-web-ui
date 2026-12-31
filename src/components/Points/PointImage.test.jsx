import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import PointImage from './PointImage';
import { clearImageAuthorizationCache } from './imageAuthorization';
import { useClient } from '../../context/client-context';

vi.mock('../../context/client-context', () => {
  const client = {
    getCollection: vi.fn(),
  };
  return {
    useClient: () => ({ client, settings: { apiKey: '' } }),
  };
});

const COLLECTION = 'images';
const AUTH = 'Basic dXNlcjpwYXNz';
// jsdom serves the page from http://localhost
const IMG_A = 'http://localhost:8080/img/a.jpg';
const IMG_B = 'http://localhost:8080/img/b.png';
const FOREIGN_IMG = 'https://attacker.example/x.jpg';

// The loading placeholder shares the accessible name, so wait for the real <img>.
const findImg = async (name) => {
  await waitFor(() => expect(screen.getByRole('img', { name }).tagName).toBe('IMG'));
  return screen.getByRole('img', { name });
};

const collectionInfo = (metadata) => ({ status: 'green', config: { params: {}, metadata } });

describe('PointImage', () => {
  let fetchMock;
  let blobCounter;

  beforeEach(() => {
    clearImageAuthorizationCache();
    useClient().client.getCollection.mockReset();

    blobCounter = 0;
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: () => Promise.resolve(new Blob(['x'])) });
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++blobCounter}`);
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders the plain URL without fetching when there is no image_authorization', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ env: 'prod' }));

    render(<PointImage data={{ image: IMG_A }} collectionName={COLLECTION} />);

    const img = await findImg(IMG_A);
    expect(img).toHaveAttribute('src', IMG_A);
    expect(client.getCollection).toHaveBeenCalledWith(COLLECTION);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renders the plain URL when the collection has no metadata at all', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue({ config: { params: {} } });

    render(<PointImage data={{ image: IMG_A }} collectionName={COLLECTION} />);

    expect(await findImg(IMG_A)).toHaveAttribute('src', IMG_A);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to the plain URL and warns once when collection info fails', async () => {
    const { client } = useClient();
    client.getCollection.mockRejectedValue(new Error('forbidden'));

    render(<PointImage data={{ a: IMG_A, b: IMG_B }} collectionName={COLLECTION} />);

    expect(await findImg(IMG_A)).toHaveAttribute('src', IMG_A);
    expect(screen.getByRole('img', { name: IMG_B })).toHaveAttribute('src', IMG_B);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('fetches the image with the exact stored Authorization value and renders a blob URL', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ image_authorization: AUTH }));

    render(<PointImage data={{ image: IMG_A }} collectionName={COLLECTION} />);

    expect((await findImg(IMG_A)).getAttribute('src')).toMatch(/^blob:/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(IMG_A);
    expect(options.headers.Authorization).toBe(AUTH);
  });

  it('accepts the raw REST shape with a result wrapper', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue({ result: collectionInfo({ image_authorization: AUTH }) });

    render(<PointImage data={{ image: IMG_A }} collectionName={COLLECTION} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(AUTH);
  });

  it('requests collection info once for several images in the same collection', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ image_authorization: AUTH }));

    render(
      <>
        <PointImage data={{ a: IMG_A, b: IMG_B }} collectionName={COLLECTION} />
        <PointImage data={{ c: 'http://localhost:8080/img/c.webp' }} collectionName={COLLECTION} />
      </>
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(client.getCollection).toHaveBeenCalledTimes(1);
  });

  it('does not send the header to a host outside the allowed set', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ image_authorization: AUTH }));

    render(<PointImage data={{ image: FOREIGN_IMG }} collectionName={COLLECTION} />);

    expect(await findImg(FOREIGN_IMG)).toHaveAttribute('src', FOREIGN_IMG);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the header to an origin listed in image_authorization_origins', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(
      collectionInfo({ image_authorization: AUTH, image_authorization_origins: ['https://attacker.example'] })
    );

    render(<PointImage data={{ image: FOREIGN_IMG }} collectionName={COLLECTION} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(AUTH);
  });

  it('renders a placeholder without crashing when the image fetch fails', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ image_authorization: AUTH }));
    fetchMock.mockResolvedValue({ ok: false, status: 401 });

    render(<PointImage data={{ image: IMG_A }} collectionName={COLLECTION} />);

    await waitFor(() => expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('401')));
    const placeholder = screen.getByRole('img', { name: IMG_A });
    expect(placeholder.tagName).toBe('DIV');
    expect(placeholder).toHaveAttribute('title', IMG_A);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(console.warn.mock.calls.flat().join(' ')).not.toContain(AUTH);
  });

  it('loads the fullscreen image with the header too', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ image_authorization: AUTH }));

    render(<PointImage data={{ image: IMG_A }} collectionName={COLLECTION} />);

    fireEvent.click(await findImg(IMG_A));

    await waitFor(() => expect(screen.getAllByRole('img', { name: IMG_A, hidden: true })).toHaveLength(2));
    await waitFor(() => {
      screen.getAllByRole('img', { name: IMG_A, hidden: true }).forEach((img) => {
        expect(img.getAttribute('src')).toMatch(/^blob:/);
      });
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mock.calls.forEach(([, options]) => expect(options.headers.Authorization).toBe(AUTH));
  });

  it('falls back to the :collectionName route param when no prop is passed', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ image_authorization: AUTH }));

    render(
      <MemoryRouter initialEntries={[`/collections/${COLLECTION}/graph`]}>
        <Routes>
          <Route path="/collections/:collectionName/graph" element={<PointImage data={{ image: IMG_A }} />} />
        </Routes>
      </MemoryRouter>
    );

    expect((await findImg(IMG_A)).getAttribute('src')).toMatch(/^blob:/);
    expect(client.getCollection).toHaveBeenCalledWith(COLLECTION);
  });

  it('revokes the object URL on unmount', async () => {
    const { client } = useClient();
    client.getCollection.mockResolvedValue(collectionInfo({ image_authorization: AUTH }));

    const { unmount } = render(<PointImage data={{ image: IMG_A }} collectionName={COLLECTION} />);

    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
    const blobUrl = URL.createObjectURL.mock.results[0].value;
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(blobUrl);
  });
});
