import { useState } from 'react';
import {
  articleRouteRef,
  DeleteModal,
  linkRouteRef,
  ObsoleteModal,
  qetaTranslationRef,
  questionRouteRef,
  RelativeTimeWithTooltip,
  useCanReview,
  useQetaApi,
  UserLink,
  ValidReviewModal,
} from '@drodil/backstage-plugin-qeta-react';
import { useRouteRef } from '@backstage/core-plugin-api';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { Link } from 'react-router-dom';
import {
  Alert,
  Box,
  ButtonIcon,
  Cell,
  CellText,
  Flex,
  SearchField,
  Table,
  Text,
  Tooltip,
  TooltipTrigger,
  useTable,
  type ColumnConfig,
  type SortDescriptor,
} from '@backstage/ui';
import { RiCheckLine, RiForbidLine, RiDeleteBinLine } from '@remixicon/react';
import { Post } from '@drodil/backstage-plugin-qeta-common';

const compare = (a: Post, b: Post, column: string): number => {
  switch (column) {
    case 'title':
      return a.title.localeCompare(b.title);
    case 'author':
      return a.author.localeCompare(b.author);
    case 'created':
      return new Date(a.created).getTime() - new Date(b.created).getTime();
    case 'healthScore':
      return (a.healthScore ?? 0) - (b.healthScore ?? 0);
    default:
      return 0;
  }
};

/** @internal */
export const sortPosts = (posts: Post[], sort: SortDescriptor): Post[] =>
  posts.toSorted((a, b) =>
    sort.direction === 'descending'
      ? compare(b, a, sort.column.toString())
      : compare(a, b, sort.column.toString()),
  );

/** @internal */
export const searchPosts = (posts: Post[], search: string): Post[] => {
  const query = search.trim().toLowerCase();
  if (!query) {
    return posts;
  }
  return posts.filter(
    post =>
      post.title.toLowerCase().includes(query) ||
      post.author.toLowerCase().includes(query),
  );
};

export const ReviewPage = () => {
  const { t } = useTranslationRef(qetaTranslationRef);
  const {
    value: response,
    loading,
    error,
    retry,
  } = useQetaApi(api =>
    api.getPosts({
      reviewNeeded: true,
      includeHealth: true,
      includeVotes: false,
      includeAttachments: false,
      includeExperts: false,
      includeTags: false,
      order: 'asc',
      orderBy: 'created',
      includeEntities: false,
      includeAnswers: false,
      checkAccess: true,
    }),
  );

  const questionRoute = useRouteRef(questionRouteRef);
  const articleRoute = useRouteRef(articleRouteRef);
  const linkRoute = useRouteRef(linkRouteRef);
  const { canReview } = useCanReview();

  const getPostLink = (post: Post) => {
    if (post.type === 'article') {
      return articleRoute({ id: post.id.toString() });
    }
    if (post.type === 'question') {
      return questionRoute({ id: post.id.toString() });
    }
    if (post.type === 'link') {
      return linkRoute({ id: post.id.toString() });
    }
    return '#';
  };

  const [openObsoleteModal, setOpenObsoleteModal] = useState(false);
  const [openValidModal, setOpenValidModal] = useState(false);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [openDeleteModal, setOpenDeleteModal] = useState(false);
  const [postToDelete, setPostToDelete] = useState<Post | null>(null);

  const openMarkObsolete = (post: Post) => {
    setSelectedPost(post);
    setOpenObsoleteModal(true);
  };

  const openMarkValid = (post: Post) => {
    setSelectedPost(post);
    setOpenValidModal(true);
  };

  const openDelete = (post: Post) => {
    setPostToDelete(post);
    setOpenDeleteModal(true);
  };

  const columnConfig: ColumnConfig<Post>[] = [
    {
      id: 'title',
      label: t('reviewPage.table.title'),
      isRowHeader: true,
      isSortable: true,
      cell: row => (
        <Cell>
          <Link to={getPostLink(row)}>{row.title}</Link>
        </Cell>
      ),
    },
    {
      id: 'author',
      label: t('reviewPage.table.author'),
      isSortable: true,
      cell: row => (
        <Cell>
          <UserLink entityRef={row.author} />
        </Cell>
      ),
    },
    {
      id: 'created',
      label: t('reviewPage.table.created'),
      isSortable: true,
      cell: row => (
        <Cell>
          <RelativeTimeWithTooltip value={row.created} />
        </Cell>
      ),
    },
    {
      id: 'healthScore',
      label: t('reviewPage.table.healthScore'),
      isSortable: true,
      cell: row => <CellText title={`${row.healthScore ?? 0}%`} />,
    },
    {
      id: 'actions',
      label: t('reviewPage.table.actions'),
      cell: row => (
        <Cell>
          <Flex gap="2">
            <TooltipTrigger>
              <ButtonIcon
                aria-label={t('contentHealth.markValid')}
                size="small"
                variant="tertiary"
                onPress={() => openMarkValid(row)}
                icon={<RiCheckLine size={16} />}
              />
              <Tooltip>{t('contentHealth.markValid')}</Tooltip>
            </TooltipTrigger>
            <TooltipTrigger>
              <ButtonIcon
                aria-label={t('contentHealth.markObsolete')}
                size="small"
                variant="tertiary"
                onPress={() => openMarkObsolete(row)}
                icon={<RiForbidLine size={16} />}
              />
              <Tooltip>{t('contentHealth.markObsolete')}</Tooltip>
            </TooltipTrigger>
            {row.canDelete && (
              <TooltipTrigger>
                <ButtonIcon
                  aria-label={t('deleteModal.deleteButton')}
                  size="small"
                  variant="tertiary"
                  onPress={() => openDelete(row)}
                  icon={<RiDeleteBinLine size={16} />}
                />
                <Tooltip>{t('deleteModal.deleteButton')}</Tooltip>
              </TooltipTrigger>
            )}
          </Flex>
        </Cell>
      ),
    },
  ];

  const { tableProps, search } = useTable<Post>({
    mode: 'complete',
    data: loading ? undefined : (response?.posts ?? []),
    paginationOptions: { pageSize: 10 },
    sortFn: sortPosts,
    searchFn: searchPosts,
  });

  if (!canReview) {
    return null;
  }

  if (error) {
    return (
      <Alert
        status="danger"
        title={t('reviewPage.errorLoading')}
        description={error.message}
      />
    );
  }

  return (
    <>
      <Box mb="4">
        <Text variant="body-medium">{t('reviewPage.description')}</Text>
      </Box>
      <Flex direction="column" gap="3">
        <Text as="h2" variant="title-small">
          {t('reviewPage.title')}
        </Text>
        <SearchField
          aria-label={t('common.search')}
          placeholder={t('common.search')}
          value={search.value}
          onChange={search.onChange}
        />
        <Table
          columnConfig={columnConfig}
          emptyState={
            <Text>
              {search.value.trim()
                ? t('reviewPage.noMatches')
                : t('reviewPage.empty')}
            </Text>
          }
          {...tableProps}
        />
      </Flex>

      {selectedPost && (
        <>
          <ObsoleteModal
            open={openObsoleteModal}
            onClose={() => {
              setOpenObsoleteModal(false);
              setSelectedPost(null);
            }}
            post={selectedPost}
            onConfirm={retry}
          />
          <ValidReviewModal
            open={openValidModal}
            onClose={() => {
              setOpenValidModal(false);
              setSelectedPost(null);
            }}
            post={selectedPost}
            onConfirm={retry}
          />
        </>
      )}

      {postToDelete && (
        <DeleteModal
          open={openDeleteModal}
          onClose={() => {
            setOpenDeleteModal(false);
            setPostToDelete(null);
          }}
          entity={postToDelete}
          onDelete={retry}
        />
      )}
    </>
  );
};
