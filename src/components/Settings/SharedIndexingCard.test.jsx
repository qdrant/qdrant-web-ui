import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SharedIndexingCard, { SHARED_INDEXING_PATH } from './SharedIndexingCard';

const { get, put } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('../../common/axios', () => ({ axiosInstance: { get, put } }));

const respond = (result) => Promise.resolve({ data: { result, status: 'ok' } });
const httpError = (status, message) => {
  const err = new Error(`Request failed with status code ${status}`);
  err.response = { status, data: message ? { status: { error: message } } : '' };
  return Promise.reject(err);
};

const switchInput = () => screen.getByRole('checkbox', { name: 'Enable shared indexing' });

describe('SharedIndexingCard', () => {
  beforeEach(() => {
    get.mockReset();
    put.mockReset();
  });

  it('shows the switch state reported by the server', async () => {
    get.mockImplementation(() => respond({ configured: true, enabled: true }));
    render(<SharedIndexingCard />);

    await waitFor(() => expect(switchInput()).toBeChecked());
    expect(switchInput()).toBeEnabled();
    expect(get).toHaveBeenCalledWith(SHARED_INDEXING_PATH);
    expect(screen.getByText('New index builds go to the indexing service')).toBeInTheDocument();
  });

  it('turns shared indexing on with wait=true', async () => {
    let enabled = false;
    get.mockImplementation(() => respond({ configured: true, enabled }));
    put.mockImplementation((_url, body) => {
      enabled = body.enabled;
      return respond(true);
    });
    render(<SharedIndexingCard />);

    await waitFor(() => expect(switchInput()).toBeEnabled());
    expect(switchInput()).not.toBeChecked();
    fireEvent.click(switchInput());

    await waitFor(() => expect(put).toHaveBeenCalledWith(`${SHARED_INDEXING_PATH}?wait=true`, { enabled: true }));
    await waitFor(() => expect(switchInput()).toBeChecked());
    await waitFor(() => expect(switchInput()).toBeEnabled());
  });

  it('restores the switch and shows the error when the change is refused', async () => {
    get.mockImplementation(() => respond({ configured: true, enabled: false }));
    put.mockImplementation(() => httpError(400, 'Not all peers support it'));
    render(<SharedIndexingCard />);

    await waitFor(() => expect(switchInput()).toBeEnabled());
    fireEvent.click(switchInput());

    expect(await screen.findByText('Not all peers support it')).toBeInTheDocument();
    await waitFor(() => expect(switchInput()).toBeEnabled());
    expect(switchInput()).not.toBeChecked();
  });

  it('disables the switch when the indexing service is not configured', async () => {
    get.mockImplementation(() => respond({ configured: false, enabled: false }));
    render(<SharedIndexingCard />);

    expect(await screen.findByText(/indexing service is not configured/)).toBeInTheDocument();
    expect(switchInput()).toBeDisabled();
  });

  it.each([404, 403])('renders nothing when the endpoint answers %i', async (status) => {
    get.mockImplementation(() => httpError(status));
    const { container } = render(<SharedIndexingCard />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('offers a retry when loading fails', async () => {
    get.mockImplementationOnce(() => httpError(500, 'Service unavailable'));
    get.mockImplementation(() => respond({ configured: true, enabled: false }));
    render(<SharedIndexingCard />);

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(switchInput()).toBeEnabled());
  });
});
