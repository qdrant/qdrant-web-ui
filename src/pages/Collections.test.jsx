import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import Collections from './Collections';

const NAMES = ['OEM', 'OEX', 'OLD', 'Other', 'alpha'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const delays = { getCollections: 0 };

vi.mock('../context/client-context', () => {
  const value = {
    isRestricted: false,
    client: {
      getApiKey: () => '',
      getCollections: async () => {
        await sleep(delays.getCollections);
        return { collections: NAMES.map((name) => ({ name })) };
      },
      getAliases: async () => ({ aliases: [] }),
      // 'Other' loads slowly, so the search for "O" finishes after the search for "OEM"
      getCollection: async (name) => {
        await sleep(name === 'Other' ? 1200 : 200);
        return { status: 'green', config: { params: {} }, name };
      },
    },
  };
  return { useClient: () => value };
});
vi.mock('../context/telemetry-context', () => ({
  useMaxCollections: () => ({ maxCollections: null }),
}));
vi.mock('../components/Collections/CollectionsList', () => ({
  // eslint-disable-next-line react/prop-types
  default: ({ collections }) => (
    <ul>
      {collections.map((collection) => (
        <li key={collection.name}>{collection.name}</li>
      ))}
    </ul>
  ),
}));
vi.mock('../components/Snapshots/SnapshotsUpload', () => ({ SnapshotsUpload: () => null }));
vi.mock('../components/Collections/CreateCollection/CreateCollectionButton', () => ({ default: () => null }));

const type = async (input, value, wait) => {
  await act(async () => {
    fireEvent.change(input, { target: { value } });
    await sleep(wait);
  });
};

const listedCollections = () => screen.queryAllByRole('listitem').map((item) => item.textContent);

describe('Collections search', () => {
  afterEach(() => {
    delays.getCollections = 0;
  });

  it('ignores results from an older search that finish after a newer one', async () => {
    render(<Collections />);
    await act(async () => sleep(1500));
    const input = screen.getByPlaceholderText('Search Collection');

    await type(input, 'O', 150);
    await type(input, 'OE', 150);
    await type(input, 'OEM', 2000);

    expect(listedCollections()).toEqual(['OEM']);
  }, 20000);

  it('shows the full list again when the search is cleared before a pending search runs', async () => {
    render(<Collections />);
    await act(async () => sleep(1500));
    const input = screen.getByPlaceholderText('Search Collection');

    await type(input, 'OEM', 0);
    await type(input, '', 2000);

    expect(listedCollections()).toEqual(['alpha', 'OEM', 'OEX', 'OLD', 'Other']);
  }, 20000);

  it('still shows the list when a search is typed before the first load has the collection names', async () => {
    delays.getCollections = 300;
    render(<Collections />);
    const input = screen.getByPlaceholderText('Search Collection');

    await type(input, 'OEM', 2000);

    expect(listedCollections()).not.toHaveLength(0);
  }, 20000);
});
