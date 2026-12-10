import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import JwtForm from './JwtForm';

vi.mock('../../context/client-context', () => ({
  useClient: () => ({ client: { getCollections: () => Promise.resolve({ collections: [] }) } }),
}));

function renderForm(expiration) {
  render(
    <JwtForm
      expiration={expiration}
      setExpiration={vi.fn()}
      globalAccess={true}
      setGlobalAccess={vi.fn()}
      manageAccess={false}
      setManageAccess={vi.fn()}
      collections={[]}
      setConfiguredCollections={vi.fn()}
      setTokenValidatior={vi.fn()}
    />
  );
}

describe('JwtForm expiration', () => {
  it('has no expiration selected by default and asks for one', () => {
    renderForm(null);
    expect(screen.getByText('Choose when the token expires')).toBeInTheDocument();
  });

  it('does not ask once an expiration is chosen', () => {
    renderForm(30);
    expect(screen.queryByText('Choose when the token expires')).not.toBeInTheDocument();
    expect(screen.getByText('30 days')).toBeInTheDocument();
  });

  it('does not ask when "Never" is chosen', () => {
    renderForm(0);
    expect(screen.queryByText('Choose when the token expires')).not.toBeInTheDocument();
    expect(screen.getByText('Never')).toBeInTheDocument();
  });
});
