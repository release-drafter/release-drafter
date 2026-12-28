import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** The possible state reasons of an issue. */
export type IssueStateReason =
  /** An issue that has been closed as completed */
  | 'COMPLETED'
  /** An issue that has been closed as a duplicate. */
  | 'DUPLICATE'
  /** An issue that has been closed as not planned */
  | 'NOT_PLANNED'
  /** An issue that has been reopened */
  | 'REOPENED';

export type AdapterCommitFieldsFragment = { id: string, oid: string, url: string, authoredDate: string, committedDate: string, message: string, parents: { totalCount: number }, author: { name: string | null, email: string | null, avatarUrl: string, user: { __typename: 'User', login: string, url: string } | null } | null, authors: { nodes: Array<{ name: string | null, email: string | null, avatarUrl: string, user: { __typename: 'User', login: string, url: string } | null } | null> | null }, associatedPullRequests: { totalCount: number, nodes: Array<{ title: string, number: number, url?: string, body?: string, isCrossRepository: boolean, mergedAt: string | null, merged: boolean, baseRefName?: string, headRefName?: string, author:
        | { __typename: 'Bot', login: string, url: string }
        | { __typename: 'EnterpriseUserAccount', login: string, url: string }
        | { __typename: 'Mannequin', login: string, url: string }
        | { __typename: 'Organization', login: string, url: string }
        | { __typename: 'User', login: string, url: string }
       | null, baseRepository: { nameWithOwner: string } | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null> | null } | null };

export type FindClosedIssuesQueryVariables = Exact<{
  name: string;
  owner: string;
  cursor?: string | null | undefined;
  limit: number;
  since?: string | null | undefined;
  withIssueBody: boolean;
  withIssueURL: boolean;
}>;


export type FindClosedIssuesQuery = { repository: { issues: { pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: Array<{ number: number, title: string, body?: string, url?: string, createdAt: string, closedAt: string | null, stateReason: IssueStateReason | null, author:
          | { __typename: 'Bot', login: string, url: string }
          | { __typename: 'EnterpriseUserAccount', login: string, url: string }
          | { __typename: 'Mannequin', login: string, url: string }
          | { __typename: 'Organization', login: string, url: string }
          | { __typename: 'User', login: string, url: string }
         | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null> | null } } | null };

export type FindPullRequestChangedFilesQueryVariables = Exact<{
  name: string;
  owner: string;
  number: number;
  cursor?: string | null | undefined;
}>;


export type FindPullRequestChangedFilesQuery = { repository: { pullRequest: { files: { pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: Array<{ path: string } | null> | null } | null } | null } | null };

export type FindPullRequestLinkedIssuesQueryVariables = Exact<{
  name: string;
  owner: string;
  number: number;
  cursor?: string | null | undefined;
  withIssueBody: boolean;
}>;


export type FindPullRequestLinkedIssuesQuery = { repository: { pullRequest: { closingIssuesReferences: { pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: Array<{ number: number, title: string, url: string, body?: string, createdAt: string, closedAt: string | null, repository: { nameWithOwner: string }, author:
            | { __typename: 'Bot', login: string, url: string }
            | { __typename: 'EnterpriseUserAccount', login: string, url: string }
            | { __typename: 'Mannequin', login: string, url: string }
            | { __typename: 'Organization', login: string, url: string }
            | { __typename: 'User', login: string, url: string }
           | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null> | null } | null } | null } | null };

export type FindPullRequestStackQueryVariables = Exact<{
  owner: string;
  name: string;
  number: number;
  cursor?: string | null | undefined;
  withPullRequestBody: boolean;
  withPullRequestURL: boolean;
  withBaseRefName: boolean;
  withHeadRefName: boolean;
}>;


export type FindPullRequestStackQuery = { repository: { pullRequest: { stack: { id: string, entries: { pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: Array<{ position: number, pullRequest: { title: string, number: number, url?: string, body?: string, isCrossRepository: boolean, mergedAt: string | null, merged: boolean, baseRefName?: string, headRefName?: string, mergeCommit: { oid: string } | null, author:
                | { __typename: 'Bot', login: string, url: string }
                | { __typename: 'EnterpriseUserAccount', login: string, url: string }
                | { __typename: 'Mannequin', login: string, url: string }
                | { __typename: 'Organization', login: string, url: string }
                | { __typename: 'User', login: string, url: string }
               | null, baseRepository: { nameWithOwner: string } | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null } | null> | null } } | null } | null } | null };

export type FindRecentMergedPullRequestsQueryVariables = Exact<{
  name: string;
  owner: string;
  baseRefName?: string | null | undefined;
  limit: number;
  withPullRequestBody: boolean;
  withPullRequestURL: boolean;
  withBaseRefName: boolean;
  withHeadRefName: boolean;
}>;


export type FindRecentMergedPullRequestsQuery = { repository: { pullRequests: { nodes: Array<{ title: string, number: number, url?: string, body?: string, isCrossRepository: boolean, mergedAt: string | null, merged: boolean, baseRefName?: string, headRefName?: string, mergeCommit: { oid: string } | null, author:
          | { __typename: 'Bot', login: string, url: string }
          | { __typename: 'EnterpriseUserAccount', login: string, url: string }
          | { __typename: 'Mannequin', login: string, url: string }
          | { __typename: 'Organization', login: string, url: string }
          | { __typename: 'User', login: string, url: string }
         | null, baseRepository: { nameWithOwner: string } | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null> | null } } | null };

export type HydrateComparisonCommitsByIdsQueryVariables = Exact<{
  ids: Array<string | number> | string | number;
  pullRequestLimit: number;
  withPullRequestBody: boolean;
  withPullRequestURL: boolean;
  withBaseRefName: boolean;
  withHeadRefName: boolean;
}>;


export type HydrateComparisonCommitsByIdsQuery = { nodes: Array<
    | { __typename: 'AddedToMergeQueueEvent' }
    | { __typename: 'AddedToProjectEvent' }
    | { __typename: 'AddedToProjectV2Event' }
    | { __typename: 'AddedToStackEvent' }
    | { __typename: 'App' }
    | { __typename: 'ArchivedEvent' }
    | { __typename: 'AssignedEvent' }
    | { __typename: 'AutoMergeDisabledEvent' }
    | { __typename: 'AutoMergeEnabledEvent' }
    | { __typename: 'AutoRebaseEnabledEvent' }
    | { __typename: 'AutoSquashEnabledEvent' }
    | { __typename: 'AutomaticBaseChangeFailedEvent' }
    | { __typename: 'AutomaticBaseChangeSucceededEvent' }
    | { __typename: 'BaseRefChangedEvent' }
    | { __typename: 'BaseRefDeletedEvent' }
    | { __typename: 'BaseRefForcePushedEvent' }
    | { __typename: 'Blob' }
    | { __typename: 'BlockedByAddedEvent' }
    | { __typename: 'BlockedByRemovedEvent' }
    | { __typename: 'BlockingAddedEvent' }
    | { __typename: 'BlockingRemovedEvent' }
    | { __typename: 'Bot' }
    | { __typename: 'BranchProtectionRule' }
    | { __typename: 'BypassForcePushAllowance' }
    | { __typename: 'BypassPullRequestAllowance' }
    | { __typename: 'CWE' }
    | { __typename: 'CheckRun' }
    | { __typename: 'CheckSuite' }
    | { __typename: 'ClosedEvent' }
    | { __typename: 'CodeOfConduct' }
    | { __typename: 'CommentDeletedEvent' }
    | { __typename: 'Commit', id: string, oid: string, url: string, authoredDate: string, committedDate: string, message: string, parents: { totalCount: number }, author: { name: string | null, email: string | null, avatarUrl: string, user: { __typename: 'User', login: string, url: string } | null } | null, authors: { nodes: Array<{ name: string | null, email: string | null, avatarUrl: string, user: { __typename: 'User', login: string, url: string } | null } | null> | null }, associatedPullRequests: { totalCount: number, nodes: Array<{ title: string, number: number, url?: string, body?: string, isCrossRepository: boolean, mergedAt: string | null, merged: boolean, baseRefName?: string, headRefName?: string, author:
            | { __typename: 'Bot', login: string, url: string }
            | { __typename: 'EnterpriseUserAccount', login: string, url: string }
            | { __typename: 'Mannequin', login: string, url: string }
            | { __typename: 'Organization', login: string, url: string }
            | { __typename: 'User', login: string, url: string }
           | null, baseRepository: { nameWithOwner: string } | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null> | null } | null }
    | { __typename: 'CommitComment' }
    | { __typename: 'CommitCommentThread' }
    | { __typename: 'Comparison' }
    | { __typename: 'ConnectedEvent' }
    | { __typename: 'ConvertToDraftEvent' }
    | { __typename: 'ConvertedFromDraftEvent' }
    | { __typename: 'ConvertedNoteToIssueEvent' }
    | { __typename: 'ConvertedToDiscussionEvent' }
    | { __typename: 'CrossReferencedEvent' }
    | { __typename: 'DemilestonedEvent' }
    | { __typename: 'DependencyGraphManifest' }
    | { __typename: 'DeployKey' }
    | { __typename: 'DeployedEvent' }
    | { __typename: 'Deployment' }
    | { __typename: 'DeploymentEnvironmentChangedEvent' }
    | { __typename: 'DeploymentReview' }
    | { __typename: 'DeploymentStatus' }
    | { __typename: 'DisconnectedEvent' }
    | { __typename: 'Discussion' }
    | { __typename: 'DiscussionCategory' }
    | { __typename: 'DiscussionComment' }
    | { __typename: 'DiscussionPoll' }
    | { __typename: 'DiscussionPollOption' }
    | { __typename: 'DraftIssue' }
    | { __typename: 'Enterprise' }
    | { __typename: 'EnterpriseAdministratorInvitation' }
    | { __typename: 'EnterpriseIdentityProvider' }
    | { __typename: 'EnterpriseMemberInvitation' }
    | { __typename: 'EnterpriseRepositoryInfo' }
    | { __typename: 'EnterpriseServerInstallation' }
    | { __typename: 'EnterpriseServerUserAccount' }
    | { __typename: 'EnterpriseServerUserAccountEmail' }
    | { __typename: 'EnterpriseServerUserAccountsUpload' }
    | { __typename: 'EnterpriseTeam' }
    | { __typename: 'EnterpriseUserAccount' }
    | { __typename: 'Environment' }
    | { __typename: 'ExternalIdentity' }
    | { __typename: 'Gist' }
    | { __typename: 'GistComment' }
    | { __typename: 'HeadRefDeletedEvent' }
    | { __typename: 'HeadRefForcePushedEvent' }
    | { __typename: 'HeadRefRestoredEvent' }
    | { __typename: 'IpAllowListEntry' }
    | { __typename: 'Issue' }
    | { __typename: 'IssueComment' }
    | { __typename: 'IssueCommentPinnedEvent' }
    | { __typename: 'IssueCommentUnpinnedEvent' }
    | { __typename: 'IssueFieldAddedEvent' }
    | { __typename: 'IssueFieldChangedEvent' }
    | { __typename: 'IssueFieldDate' }
    | { __typename: 'IssueFieldDateValue' }
    | { __typename: 'IssueFieldMultiSelect' }
    | { __typename: 'IssueFieldMultiSelectValue' }
    | { __typename: 'IssueFieldNumber' }
    | { __typename: 'IssueFieldNumberValue' }
    | { __typename: 'IssueFieldRemovedEvent' }
    | { __typename: 'IssueFieldSingleSelect' }
    | { __typename: 'IssueFieldSingleSelectOption' }
    | { __typename: 'IssueFieldSingleSelectValue' }
    | { __typename: 'IssueFieldText' }
    | { __typename: 'IssueFieldTextValue' }
    | { __typename: 'IssueType' }
    | { __typename: 'IssueTypeAddedEvent' }
    | { __typename: 'IssueTypeChangedEvent' }
    | { __typename: 'IssueTypeRemovedEvent' }
    | { __typename: 'Label' }
    | { __typename: 'LabeledEvent' }
    | { __typename: 'Language' }
    | { __typename: 'License' }
    | { __typename: 'LinkedBranch' }
    | { __typename: 'LockedEvent' }
    | { __typename: 'Mannequin' }
    | { __typename: 'MarkedAsDuplicateEvent' }
    | { __typename: 'MarketplaceCategory' }
    | { __typename: 'MarketplaceListing' }
    | { __typename: 'MemberFeatureRequestNotification' }
    | { __typename: 'MembersCanDeleteReposClearAuditEntry' }
    | { __typename: 'MembersCanDeleteReposDisableAuditEntry' }
    | { __typename: 'MembersCanDeleteReposEnableAuditEntry' }
    | { __typename: 'MentionedEvent' }
    | { __typename: 'MergeQueue' }
    | { __typename: 'MergeQueueEntry' }
    | { __typename: 'MergedEvent' }
    | { __typename: 'MigrationSource' }
    | { __typename: 'Milestone' }
    | { __typename: 'MilestonedEvent' }
    | { __typename: 'MovedColumnsInProjectEvent' }
    | { __typename: 'OIDCProvider' }
    | { __typename: 'OauthApplicationCreateAuditEntry' }
    | { __typename: 'OrgAddBillingManagerAuditEntry' }
    | { __typename: 'OrgAddMemberAuditEntry' }
    | { __typename: 'OrgBlockUserAuditEntry' }
    | { __typename: 'OrgConfigDisableCollaboratorsOnlyAuditEntry' }
    | { __typename: 'OrgConfigEnableCollaboratorsOnlyAuditEntry' }
    | { __typename: 'OrgCreateAuditEntry' }
    | { __typename: 'OrgDisableOauthAppRestrictionsAuditEntry' }
    | { __typename: 'OrgDisableSamlAuditEntry' }
    | { __typename: 'OrgDisableTwoFactorRequirementAuditEntry' }
    | { __typename: 'OrgEnableOauthAppRestrictionsAuditEntry' }
    | { __typename: 'OrgEnableSamlAuditEntry' }
    | { __typename: 'OrgEnableTwoFactorRequirementAuditEntry' }
    | { __typename: 'OrgInviteMemberAuditEntry' }
    | { __typename: 'OrgInviteToBusinessAuditEntry' }
    | { __typename: 'OrgOauthAppAccessApprovedAuditEntry' }
    | { __typename: 'OrgOauthAppAccessBlockedAuditEntry' }
    | { __typename: 'OrgOauthAppAccessDeniedAuditEntry' }
    | { __typename: 'OrgOauthAppAccessRequestedAuditEntry' }
    | { __typename: 'OrgOauthAppAccessUnblockedAuditEntry' }
    | { __typename: 'OrgRemoveBillingManagerAuditEntry' }
    | { __typename: 'OrgRemoveMemberAuditEntry' }
    | { __typename: 'OrgRemoveOutsideCollaboratorAuditEntry' }
    | { __typename: 'OrgRestoreMemberAuditEntry' }
    | { __typename: 'OrgUnblockUserAuditEntry' }
    | { __typename: 'OrgUpdateDefaultRepositoryPermissionAuditEntry' }
    | { __typename: 'OrgUpdateMemberAuditEntry' }
    | { __typename: 'OrgUpdateMemberRepositoryCreationPermissionAuditEntry' }
    | { __typename: 'OrgUpdateMemberRepositoryInvitationPermissionAuditEntry' }
    | { __typename: 'Organization' }
    | { __typename: 'OrganizationIdentityProvider' }
    | { __typename: 'OrganizationInvitation' }
    | { __typename: 'OrganizationMigration' }
    | { __typename: 'Package' }
    | { __typename: 'PackageFile' }
    | { __typename: 'PackageTag' }
    | { __typename: 'PackageVersion' }
    | { __typename: 'ParentIssueAddedEvent' }
    | { __typename: 'ParentIssueRemovedEvent' }
    | { __typename: 'PendingAssigneeSuggestion' }
    | { __typename: 'PendingCloseSuggestion' }
    | { __typename: 'PendingFieldSuggestion' }
    | { __typename: 'PendingLabelSuggestion' }
    | { __typename: 'PendingTypeSuggestion' }
    | { __typename: 'PinnedDiscussion' }
    | { __typename: 'PinnedEnvironment' }
    | { __typename: 'PinnedEvent' }
    | { __typename: 'PinnedIssue' }
    | { __typename: 'PinnedIssueComment' }
    | { __typename: 'PlanningStatus' }
    | { __typename: 'PrivateRepositoryForkingDisableAuditEntry' }
    | { __typename: 'PrivateRepositoryForkingEnableAuditEntry' }
    | { __typename: 'Project' }
    | { __typename: 'ProjectCard' }
    | { __typename: 'ProjectColumn' }
    | { __typename: 'ProjectV2' }
    | { __typename: 'ProjectV2Field' }
    | { __typename: 'ProjectV2Item' }
    | { __typename: 'ProjectV2ItemFieldDateValue' }
    | { __typename: 'ProjectV2ItemFieldIterationValue' }
    | { __typename: 'ProjectV2ItemFieldMultiSelectValue' }
    | { __typename: 'ProjectV2ItemFieldNumberValue' }
    | { __typename: 'ProjectV2ItemFieldSingleSelectValue' }
    | { __typename: 'ProjectV2ItemFieldTextValue' }
    | { __typename: 'ProjectV2ItemStatusChangedEvent' }
    | { __typename: 'ProjectV2IterationField' }
    | { __typename: 'ProjectV2MultiSelectField' }
    | { __typename: 'ProjectV2SingleSelectField' }
    | { __typename: 'ProjectV2StatusUpdate' }
    | { __typename: 'ProjectV2View' }
    | { __typename: 'ProjectV2Workflow' }
    | { __typename: 'PublicKey' }
    | { __typename: 'PullRequest' }
    | { __typename: 'PullRequestCommit' }
    | { __typename: 'PullRequestCommitCommentThread' }
    | { __typename: 'PullRequestReview' }
    | { __typename: 'PullRequestReviewComment' }
    | { __typename: 'PullRequestReviewThread' }
    | { __typename: 'PullRequestStack' }
    | { __typename: 'PullRequestStackEntry' }
    | { __typename: 'PullRequestThread' }
    | { __typename: 'Push' }
    | { __typename: 'PushAllowance' }
    | { __typename: 'Query' }
    | { __typename: 'Reaction' }
    | { __typename: 'ReadyForReviewEvent' }
    | { __typename: 'Ref' }
    | { __typename: 'ReferencedEvent' }
    | { __typename: 'Release' }
    | { __typename: 'ReleaseAsset' }
    | { __typename: 'RemovedFromMergeQueueEvent' }
    | { __typename: 'RemovedFromProjectEvent' }
    | { __typename: 'RemovedFromProjectV2Event' }
    | { __typename: 'RemovedFromStackEvent' }
    | { __typename: 'RenamedTitleEvent' }
    | { __typename: 'ReopenedEvent' }
    | { __typename: 'RepoAccessAuditEntry' }
    | { __typename: 'RepoAddMemberAuditEntry' }
    | { __typename: 'RepoAddTopicAuditEntry' }
    | { __typename: 'RepoArchivedAuditEntry' }
    | { __typename: 'RepoChangeMergeSettingAuditEntry' }
    | { __typename: 'RepoConfigDisableAnonymousGitAccessAuditEntry' }
    | { __typename: 'RepoConfigDisableCollaboratorsOnlyAuditEntry' }
    | { __typename: 'RepoConfigDisableContributorsOnlyAuditEntry' }
    | { __typename: 'RepoConfigDisableSockpuppetDisallowedAuditEntry' }
    | { __typename: 'RepoConfigEnableAnonymousGitAccessAuditEntry' }
    | { __typename: 'RepoConfigEnableCollaboratorsOnlyAuditEntry' }
    | { __typename: 'RepoConfigEnableContributorsOnlyAuditEntry' }
    | { __typename: 'RepoConfigEnableSockpuppetDisallowedAuditEntry' }
    | { __typename: 'RepoConfigLockAnonymousGitAccessAuditEntry' }
    | { __typename: 'RepoConfigUnlockAnonymousGitAccessAuditEntry' }
    | { __typename: 'RepoCreateAuditEntry' }
    | { __typename: 'RepoDestroyAuditEntry' }
    | { __typename: 'RepoRemoveMemberAuditEntry' }
    | { __typename: 'RepoRemoveTopicAuditEntry' }
    | { __typename: 'Repository' }
    | { __typename: 'RepositoryCustomProperty' }
    | { __typename: 'RepositoryInvitation' }
    | { __typename: 'RepositoryMigration' }
    | { __typename: 'RepositoryRule' }
    | { __typename: 'RepositoryRuleset' }
    | { __typename: 'RepositoryRulesetBypassActor' }
    | { __typename: 'RepositoryTopic' }
    | { __typename: 'RepositoryVisibilityChangeDisableAuditEntry' }
    | { __typename: 'RepositoryVisibilityChangeEnableAuditEntry' }
    | { __typename: 'RepositoryVulnerabilityAlert' }
    | { __typename: 'ReviewDismissalAllowance' }
    | { __typename: 'ReviewDismissedEvent' }
    | { __typename: 'ReviewRequest' }
    | { __typename: 'ReviewRequestRemovedEvent' }
    | { __typename: 'ReviewRequestedEvent' }
    | { __typename: 'SavedReply' }
    | { __typename: 'SecurityAdvisory' }
    | { __typename: 'SponsorsActivity' }
    | { __typename: 'SponsorsListing' }
    | { __typename: 'SponsorsListingFeaturedItem' }
    | { __typename: 'SponsorsTier' }
    | { __typename: 'Sponsorship' }
    | { __typename: 'SponsorshipNewsletter' }
    | { __typename: 'Status' }
    | { __typename: 'StatusCheckRollup' }
    | { __typename: 'StatusContext' }
    | { __typename: 'SubIssueAddedEvent' }
    | { __typename: 'SubIssueRemovedEvent' }
    | { __typename: 'SubscribedEvent' }
    | { __typename: 'Tag' }
    | { __typename: 'Team' }
    | { __typename: 'TeamAddMemberAuditEntry' }
    | { __typename: 'TeamAddRepositoryAuditEntry' }
    | { __typename: 'TeamChangeParentTeamAuditEntry' }
    | { __typename: 'TeamRemoveMemberAuditEntry' }
    | { __typename: 'TeamRemoveRepositoryAuditEntry' }
    | { __typename: 'Topic' }
    | { __typename: 'TransferredEvent' }
    | { __typename: 'Tree' }
    | { __typename: 'UnarchivedEvent' }
    | { __typename: 'UnassignedEvent' }
    | { __typename: 'UnlabeledEvent' }
    | { __typename: 'UnlockedEvent' }
    | { __typename: 'UnmarkedAsDuplicateEvent' }
    | { __typename: 'UnpinnedEvent' }
    | { __typename: 'UnsubscribedEvent' }
    | { __typename: 'User' }
    | { __typename: 'UserBlockedEvent' }
    | { __typename: 'UserContentEdit' }
    | { __typename: 'UserList' }
    | { __typename: 'UserNamespaceRepository' }
    | { __typename: 'UserStatus' }
    | { __typename: 'VerifiableDomain' }
    | { __typename: 'Workflow' }
    | { __typename: 'WorkflowRun' }
    | { __typename: 'WorkflowRunFile' }
   | null> };

export type HydrateComparisonCommitsQueryVariables = Exact<{
  name: string;
  owner: string;
  headRef: string;
  cursor?: string | null | undefined;
  historyLimit: number;
  pullRequestLimit: number;
  withPullRequestBody: boolean;
  withPullRequestURL: boolean;
  withBaseRefName: boolean;
  withHeadRefName: boolean;
}>;


export type HydrateComparisonCommitsQuery = { repository: { object:
      | { __typename: 'Blob' }
      | { __typename: 'Commit', history: { pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: Array<{ id: string, oid: string, url: string, authoredDate: string, committedDate: string, message: string, parents: { totalCount: number }, author: { name: string | null, email: string | null, avatarUrl: string, user: { __typename: 'User', login: string, url: string } | null } | null, authors: { nodes: Array<{ name: string | null, email: string | null, avatarUrl: string, user: { __typename: 'User', login: string, url: string } | null } | null> | null }, associatedPullRequests: { totalCount: number, nodes: Array<{ title: string, number: number, url?: string, body?: string, isCrossRepository: boolean, mergedAt: string | null, merged: boolean, baseRefName?: string, headRefName?: string, author:
                  | { __typename: 'Bot', login: string, url: string }
                  | { __typename: 'EnterpriseUserAccount', login: string, url: string }
                  | { __typename: 'Mannequin', login: string, url: string }
                  | { __typename: 'Organization', login: string, url: string }
                  | { __typename: 'User', login: string, url: string }
                 | null, baseRepository: { nameWithOwner: string } | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null> | null } | null } | null> | null } }
      | { __typename: 'Tag' }
      | { __typename: 'Tree' }
     | null } | null };

export type PollCommitAssociationsQueryVariables = Exact<{
  ids: Array<string | number> | string | number;
  pullRequestLimit: number;
  withPullRequestBody: boolean;
  withPullRequestURL: boolean;
  withBaseRefName: boolean;
  withHeadRefName: boolean;
}>;


export type PollCommitAssociationsQuery = { nodes: Array<
    | { id: string, associatedPullRequests: { totalCount: number, nodes: Array<{ title: string, number: number, url?: string, body?: string, isCrossRepository: boolean, mergedAt: string | null, merged: boolean, baseRefName?: string, headRefName?: string, mergeCommit: { oid: string } | null, author:
            | { __typename: 'Bot', login: string, url: string }
            | { __typename: 'EnterpriseUserAccount', login: string, url: string }
            | { __typename: 'Mannequin', login: string, url: string }
            | { __typename: 'Organization', login: string, url: string }
            | { __typename: 'User', login: string, url: string }
           | null, baseRepository: { nameWithOwner: string } | null, labels: { nodes: Array<{ name: string } | null> | null } | null } | null> | null } | null }
    | Record<PropertyKey, never>
   | null> };

export type AdapterPullRequestFieldsFragment = { title: string, number: number, url?: string, body?: string, isCrossRepository: boolean, mergedAt: string | null, merged: boolean, baseRefName?: string, headRefName?: string, author:
    | { __typename: 'Bot', login: string, url: string }
    | { __typename: 'EnterpriseUserAccount', login: string, url: string }
    | { __typename: 'Mannequin', login: string, url: string }
    | { __typename: 'Organization', login: string, url: string }
    | { __typename: 'User', login: string, url: string }
   | null, baseRepository: { nameWithOwner: string } | null, labels: { nodes: Array<{ name: string } | null> | null } | null };

export type ResolveCommitishQueryVariables = Exact<{
  name: string;
  owner: string;
  expression: string;
}>;


export type ResolveCommitishQuery = { repository: { object:
      | { __typename: 'Blob', oid: string }
      | { __typename: 'Commit', oid: string }
      | { __typename: 'Tag', oid: string }
      | { __typename: 'Tree', oid: string }
     | null } | null };

export type ResolvePullRequestCommitishQueryVariables = Exact<{
  name: string;
  owner: string;
  number: number;
}>;


export type ResolvePullRequestCommitishQuery = { repository: { pullRequest: { headRefOid: string, mergeCommit: { oid: string } | null, potentialMergeCommit: { oid: string } | null } | null } | null };

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const AdapterPullRequestFieldsFragmentDoc = /*#__PURE__*/ new TypedDocumentString(`
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}
    `, {"fragmentName":"AdapterPullRequestFields"}) as unknown as TypedDocumentString<AdapterPullRequestFieldsFragment, unknown>;
export const AdapterCommitFieldsFragmentDoc = /*#__PURE__*/ new TypedDocumentString(`
    fragment AdapterCommitFields on Commit {
  id
  oid
  url
  authoredDate
  committedDate
  message
  parents {
    totalCount
  }
  author {
    name
    email
    avatarUrl
    user {
      __typename
      login
      url
    }
  }
  authors(first: 100) {
    nodes {
      name
      email
      avatarUrl
      user {
        __typename
        login
        url
      }
    }
  }
  associatedPullRequests(first: $pullRequestLimit) {
    totalCount
    nodes {
      ...AdapterPullRequestFields
    }
  }
}
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`, {"fragmentName":"AdapterCommitFields"}) as unknown as TypedDocumentString<AdapterCommitFieldsFragment, unknown>;
export const FindClosedIssuesDocument = /*#__PURE__*/ new TypedDocumentString(`
    query findClosedIssues($name: String!, $owner: String!, $cursor: String, $limit: Int!, $since: DateTime, $withIssueBody: Boolean!, $withIssueURL: Boolean!) {
  repository(name: $name, owner: $owner) {
    issues(
      states: [CLOSED]
      filterBy: { since: $since }
      orderBy: { field: UPDATED_AT, direction: DESC }
      first: $limit
      after: $cursor
    ) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        number
        title
        body @include(if: $withIssueBody)
        url @include(if: $withIssueURL)
        createdAt
        closedAt
        stateReason
        author {
          __typename
          login
          url
        }
        labels(first: 100) {
          nodes {
            name
          }
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<FindClosedIssuesQuery, FindClosedIssuesQueryVariables>;
export const FindPullRequestChangedFilesDocument = /*#__PURE__*/ new TypedDocumentString(`
    query findPullRequestChangedFiles($name: String!, $owner: String!, $number: Int!, $cursor: String) {
  repository(name: $name, owner: $owner) {
    pullRequest(number: $number) {
      files(first: 100, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          path
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<FindPullRequestChangedFilesQuery, FindPullRequestChangedFilesQueryVariables>;
export const FindPullRequestLinkedIssuesDocument = /*#__PURE__*/ new TypedDocumentString(`
    query findPullRequestLinkedIssues($name: String!, $owner: String!, $number: Int!, $cursor: String, $withIssueBody: Boolean!) {
  repository(name: $name, owner: $owner) {
    pullRequest(number: $number) {
      closingIssuesReferences(first: 100, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          number
          title
          url
          body @include(if: $withIssueBody)
          createdAt
          closedAt
          repository {
            nameWithOwner
          }
          author {
            __typename
            login
            url
          }
          labels(first: 100) {
            nodes {
              name
            }
          }
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<FindPullRequestLinkedIssuesQuery, FindPullRequestLinkedIssuesQueryVariables>;
export const FindPullRequestStackDocument = /*#__PURE__*/ new TypedDocumentString(`
    query findPullRequestStack($owner: String!, $name: String!, $number: Int!, $cursor: String, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      stack {
        id
        entries(first: 100, after: $cursor) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            position
            pullRequest {
              ...AdapterPullRequestFields
              mergeCommit {
                oid
              }
            }
          }
        }
      }
    }
  }
}
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`) as unknown as TypedDocumentString<FindPullRequestStackQuery, FindPullRequestStackQueryVariables>;
export const FindRecentMergedPullRequestsDocument = /*#__PURE__*/ new TypedDocumentString(`
    query findRecentMergedPullRequests($name: String!, $owner: String!, $baseRefName: String, $limit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  repository(name: $name, owner: $owner) {
    pullRequests(
      states: [MERGED]
      baseRefName: $baseRefName
      orderBy: { field: UPDATED_AT, direction: DESC }
      first: $limit
    ) {
      nodes {
        ...AdapterPullRequestFields
        mergeCommit {
          oid
        }
      }
    }
  }
}
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`) as unknown as TypedDocumentString<FindRecentMergedPullRequestsQuery, FindRecentMergedPullRequestsQueryVariables>;
export const HydrateComparisonCommitsByIdsDocument = /*#__PURE__*/ new TypedDocumentString(`
    query hydrateComparisonCommitsByIds($ids: [ID!]!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  nodes(ids: $ids) {
    __typename
    ...AdapterCommitFields
  }
}
    fragment AdapterCommitFields on Commit {
  id
  oid
  url
  authoredDate
  committedDate
  message
  parents {
    totalCount
  }
  author {
    name
    email
    avatarUrl
    user {
      __typename
      login
      url
    }
  }
  authors(first: 100) {
    nodes {
      name
      email
      avatarUrl
      user {
        __typename
        login
        url
      }
    }
  }
  associatedPullRequests(first: $pullRequestLimit) {
    totalCount
    nodes {
      ...AdapterPullRequestFields
    }
  }
}
fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`) as unknown as TypedDocumentString<HydrateComparisonCommitsByIdsQuery, HydrateComparisonCommitsByIdsQueryVariables>;
export const HydrateComparisonCommitsDocument = /*#__PURE__*/ new TypedDocumentString(`
    query hydrateComparisonCommits($name: String!, $owner: String!, $headRef: String!, $cursor: String, $historyLimit: Int!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  repository(name: $name, owner: $owner) {
    object(expression: $headRef) {
      __typename
      ... on Commit {
        history(first: $historyLimit, after: $cursor) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            ...AdapterCommitFields
          }
        }
      }
    }
  }
}
    fragment AdapterCommitFields on Commit {
  id
  oid
  url
  authoredDate
  committedDate
  message
  parents {
    totalCount
  }
  author {
    name
    email
    avatarUrl
    user {
      __typename
      login
      url
    }
  }
  authors(first: 100) {
    nodes {
      name
      email
      avatarUrl
      user {
        __typename
        login
        url
      }
    }
  }
  associatedPullRequests(first: $pullRequestLimit) {
    totalCount
    nodes {
      ...AdapterPullRequestFields
    }
  }
}
fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`) as unknown as TypedDocumentString<HydrateComparisonCommitsQuery, HydrateComparisonCommitsQueryVariables>;
export const PollCommitAssociationsDocument = /*#__PURE__*/ new TypedDocumentString(`
    query pollCommitAssociations($ids: [ID!]!, $pullRequestLimit: Int!, $withPullRequestBody: Boolean!, $withPullRequestURL: Boolean!, $withBaseRefName: Boolean!, $withHeadRefName: Boolean!) {
  nodes(ids: $ids) {
    ... on Commit {
      id
      associatedPullRequests(first: $pullRequestLimit) {
        totalCount
        nodes {
          ...AdapterPullRequestFields
          mergeCommit {
            oid
          }
        }
      }
    }
  }
}
    fragment AdapterPullRequestFields on PullRequest {
  title
  number
  url @include(if: $withPullRequestURL)
  body @include(if: $withPullRequestBody)
  author {
    __typename
    login
    url
  }
  baseRepository {
    nameWithOwner
  }
  isCrossRepository
  mergedAt
  labels(first: 100) {
    nodes {
      name
    }
  }
  merged
  baseRefName @include(if: $withBaseRefName)
  headRefName @include(if: $withHeadRefName)
}`) as unknown as TypedDocumentString<PollCommitAssociationsQuery, PollCommitAssociationsQueryVariables>;
export const ResolveCommitishDocument = /*#__PURE__*/ new TypedDocumentString(`
    query resolveCommitish($name: String!, $owner: String!, $expression: String!) {
  repository(name: $name, owner: $owner) {
    object(expression: $expression) {
      __typename
      oid
    }
  }
}
    `) as unknown as TypedDocumentString<ResolveCommitishQuery, ResolveCommitishQueryVariables>;
export const ResolvePullRequestCommitishDocument = /*#__PURE__*/ new TypedDocumentString(`
    query resolvePullRequestCommitish($name: String!, $owner: String!, $number: Int!) {
  repository(name: $name, owner: $owner) {
    pullRequest(number: $number) {
      headRefOid
      mergeCommit {
        oid
      }
      potentialMergeCommit {
        oid
      }
    }
  }
}
    `) as unknown as TypedDocumentString<ResolvePullRequestCommitishQuery, ResolvePullRequestCommitishQueryVariables>;