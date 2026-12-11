import { fireEvent, render, screen, within } from '@testing-library/react';
import { wrapInTestApp } from '@backstage/test-utils';
import { Post } from '@drodil/backstage-plugin-qeta-common';
import { ReviewPage, searchPosts, sortPosts } from './ReviewPage';

const post = (
  id: number,
  overrides: Omit<Partial<Post>, 'created'> & { created?: string },
): Post =>
  ({
    id,
    type: 'question',
    title: `Post ${id}`,
    author: 'user:default/alice',
    created: '2026-01-01T00:00:00.000Z',
    healthScore: 50,
    canDelete: false,
    ...overrides,
  }) as unknown as Post;

const posts = [
  post(1, { title: 'Banana', author: 'user:default/carol', healthScore: 80 }),
  post(2, {
    title: 'apple',
    author: 'user:default/alice',
    healthScore: 20,
    created: '2026-03-01T00:00:00.000Z',
  }),
  post(3, {
    title: 'Cherry',
    author: 'user:default/bob',
    healthScore: undefined,
    created: '2026-02-01T00:00:00.000Z',
  }),
];

let mockPosts: Post[] | undefined = posts;
let mockCanReview = true;
let mockError: Error | undefined;

jest.mock('@drodil/backstage-plugin-qeta-react', () => ({
  ...jest.requireActual('@drodil/backstage-plugin-qeta-react'),
  useQetaApi: () => ({
    value: mockPosts ? { posts: mockPosts } : undefined,
    loading: false,
    error: mockError,
    retry: jest.fn(),
  }),
  useCanReview: () => ({ canReview: mockCanReview }),
  UserLink: ({ entityRef }: { entityRef: string }) => <span>{entityRef}</span>,
  RelativeTimeWithTooltip: ({ value }: { value: string }) => (
    <span>{value}</span>
  ),
  ObsoleteModal: () => null,
  ValidReviewModal: () => null,
  DeleteModal: () => null,
}));

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useRouteRef: () => (params: { id: string }) => `/qeta/post/${params.id}`,
}));

const renderPage = () => render(wrapInTestApp(<ReviewPage />));

const titles = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map(row => within(row).getAllByRole('rowheader')[0].textContent);

describe('sortPosts', () => {
  it.each([
    ['title', 'ascending', ['apple', 'Banana', 'Cherry']],
    ['title', 'descending', ['Cherry', 'Banana', 'apple']],
    ['healthScore', 'ascending', ['Cherry', 'apple', 'Banana']],
    ['created', 'descending', ['apple', 'Cherry', 'Banana']],
    ['author', 'ascending', ['apple', 'Cherry', 'Banana']],
  ] as const)('sorts by %s %s', (column, direction, expected) => {
    expect(sortPosts(posts, { column, direction }).map(p => p.title)).toEqual(
      expected,
    );
  });

  it('keeps the order for an unknown column', () => {
    expect(
      sortPosts(posts, { column: 'actions', direction: 'ascending' }),
    ).toEqual(posts);
  });

  it('does not change the array it sorts', () => {
    const input = [...posts];

    const sorted = sortPosts(input, {
      column: 'title',
      direction: 'ascending',
    });

    expect(sorted).not.toEqual(input);
    expect(input).toEqual(posts);
  });
});

describe('searchPosts', () => {
  it('matches the title and the author, ignoring case', () => {
    expect(searchPosts(posts, 'BANANA').map(p => p.id)).toEqual([1]);
    expect(searchPosts(posts, 'user:default/bob').map(p => p.id)).toEqual([3]);
  });

  it('returns every post for an empty or blank search', () => {
    expect(searchPosts(posts, '')).toEqual(posts);
    expect(searchPosts(posts, '   ')).toEqual(posts);
  });

  it('returns nothing when no post matches', () => {
    expect(searchPosts(posts, 'zzz')).toEqual([]);
  });
});

describe('ReviewPage', () => {
  beforeEach(() => {
    mockPosts = posts;
    mockCanReview = true;
    mockError = undefined;
  });

  it('lists the posts to review with their health score', () => {
    renderPage();

    expect(titles()).toEqual(['Banana', 'apple', 'Cherry']);
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
  });

  it('filters the rows with the search field', () => {
    renderPage();

    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'cherry' },
    });

    expect(titles()).toEqual(['Cherry']);
  });

  it('sorts when a sortable column header is pressed', () => {
    renderPage();

    fireEvent.click(screen.getByRole('columnheader', { name: /title/i }));

    expect(titles()).toEqual(['apple', 'Banana', 'Cherry']);
  });

  it('shows no delete button for a post the user cannot delete', () => {
    renderPage();

    expect(screen.queryByLabelText(/delete/i)).not.toBeInTheDocument();
  });

  it('shows the delete button for a post the user can delete', () => {
    mockPosts = [post(4, { title: 'Deletable', canDelete: true })];
    renderPage();

    expect(screen.getByLabelText(/delete/i)).toBeInTheDocument();
  });

  it('says there is nothing to review when the list is empty', () => {
    mockPosts = [];
    renderPage();

    expect(
      screen.getByText('There are no posts to review'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('No posts match your search'),
    ).not.toBeInTheDocument();
  });

  it('says nothing matches when a search finds no post', () => {
    renderPage();

    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'zzz' },
    });

    expect(screen.getByText('No posts match your search')).toBeInTheDocument();
    expect(
      screen.queryByText('There are no posts to review'),
    ).not.toBeInTheDocument();
  });

  it('renders nothing for a user who cannot review', () => {
    mockCanReview = false;
    const { container } = renderPage();

    expect(container).not.toHaveTextContent('Banana');
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });

  it('shows the error instead of the table when loading fails', () => {
    mockError = new Error('boom');
    renderPage();

    expect(screen.getByText('boom')).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });
});
