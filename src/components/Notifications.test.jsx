import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Notifications from './Notifications';

// The issue message embeds a field name from a search request, so a reader can put markup in it.
const MARKUP = '<img src=x onerror=alert(document.domain)>';

const action = {
  method: 'PUT',
  uri: '/collections/test/index',
  headers: {},
  body: { field_name: MARKUP, field_schema: 'keyword' },
};

const ISSUES = [
  {
    id: 'UNINDEXED_FIELD/test/immediate',
    description: `Unindexed field '${MARKUP}' might be slowing queries down in collection 'test'`,
    solution: {
      immediate: {
        message: `Create an index on field '${MARKUP}' of schema "keyword" in collection 'test'.`,
        action,
      },
    },
    timestamp: '2026-12-10T00:00:00Z',
  },
  {
    id: 'UNINDEXED_FIELD/test/choice',
    description: `Unindexed field '${MARKUP}' might be slowing queries down in collection 'test'`,
    solution: {
      immediate_choice: [
        { message: `Create an index on field '${MARKUP}' of schema "integer" in collection 'test'.`, action },
        { message: `Create an index on field '${MARKUP}' of schema "float" in collection 'test'.`, action },
      ],
    },
    timestamp: '2026-12-10T00:00:00Z',
  },
];

vi.mock('../common/axios', () => ({
  axiosInstance: {
    get: vi.fn(() => Promise.resolve({ data: { result: { issues: ISSUES } } })),
    delete: vi.fn(),
  },
}));

// The code block uses Monaco, which does not run in jsdom.
vi.mock('./Common/CodeBlock/CodeBlock', () => ({
  CodeBlock: () => null,
}));

describe('Notifications', () => {
  it('renders issue messages as text, not as HTML', async () => {
    const { baseElement } = render(<Notifications />);
    fireEvent.click(await screen.findByLabelText('unreadNotifications'));

    expect(
      await screen.findByText(`Create an index on field '${MARKUP}' of schema "keyword" in collection 'test'.`)
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Create an index on field '${MARKUP}' of schema "integer" in collection 'test'.`)
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Create an index on field '${MARKUP}' of schema "float" in collection 'test'.`)
    ).toBeInTheDocument();
    expect(baseElement.querySelector('img')).toBeNull();
  });
});
