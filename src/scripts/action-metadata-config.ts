import type { ActionInput as AutolabelerActionInput } from '#gh-actions/autolabeler/action-input.schema.ts'
import type { actionOutputNames as autolabelerOutputNames } from '#gh-actions/autolabeler/action-metadata.ts'
import type { ActionInput as CheckPrActionInput } from '#gh-actions/check-pr/action-input.schema.ts'
import type { actionOutputNames as checkPrOutputNames } from '#gh-actions/check-pr/action-metadata.ts'
import type { ActionInput as CommentActionInput } from '#gh-actions/comment/action-input.schema.ts'
import type { actionOutputNames as commentOutputNames } from '#gh-actions/comment/action-metadata.ts'
import type { ActionInput as DrafterActionInput } from '#gh-actions/drafter/action-input.schema.ts'
import type { actionOutputNames as drafterOutputNames } from '#gh-actions/drafter/action-metadata.ts'

type ActionParameterMetadata = {
  description: string
  required?: boolean
  default?: string
}

type ActionOutputMetadata = {
  description: string
}

type StringKeyOf<Value> = Extract<keyof Value, string>
type ExactRecord<
  Key extends string,
  Metadata extends Record<string, unknown>,
> = Metadata &
  Record<Exclude<Key, keyof Metadata>, never> &
  Record<Exclude<keyof Metadata, Key>, never>

const defineActionInputs =
  <Input>() =>
  <const Metadata extends Record<string, ActionParameterMetadata>>(
    metadata: ExactRecord<StringKeyOf<Input>, Metadata>,
  ): Metadata =>
    metadata

const defineActionOutputs =
  <Outputs extends readonly string[]>() =>
  <const Metadata extends Record<string, ActionOutputMetadata>>(
    metadata: ExactRecord<Outputs[number], Metadata>,
  ): Metadata =>
    metadata

const configNameInput = (subject: string): ActionParameterMetadata => ({
  description: `${subject} configuration target.\nA relative path starts in the repository's \`.github\` directory.\n`,
  required: false,
  default: 'release-drafter.yml',
})

const tokenInput = (purpose: string): ActionParameterMetadata => ({
  description: `Access token for ${purpose}. Default: github.token.\n`,
  default: `\${{ github.token }}`,
})

const drafterInputs = defineActionInputs<DrafterActionInput>()({
  'config-name': configNameInput('Release Drafter'),
  token: tokenInput('GitHub API requests'),
  name: {
    description:
      'Release name. This value overrides `name-template` without affecting version resolution.\n',
    required: false,
  },
  tag: {
    description:
      'Release tag. This value overrides `tag-template`. Literal tags also override the calculated version unless `version` is set.\n',
    required: false,
  },
  version: {
    description:
      'Release version. This value overrides the calculated version.\n',
    required: false,
  },
  from: {
    description:
      'Ref, tag, branch, or commit SHA to use as the change comparison baseline.\nThis value does not select the release version or the draft release to update.\n',
    required: false,
  },
  publish: {
    description: 'Publishes the created or updated release immediately.\n',
    required: false,
    default: '',
  },
  latest: {
    description: 'Marks the created or updated release as latest.\n',
    required: false,
    default: '',
  },
  'discussion-category-name': {
    description:
      'GitHub Discussion category name to create and link a discussion to when publishing a release.\nOnly applies when `publish` is `true` and requires `discussions: write` permission.\n',
    required: false,
    default: '',
  },
  prerelease: {
    description:
      'Creates a prerelease and includes changes since the previous prerelease when one exists. Default: `false`.\n',
    required: false,
    default: '',
  },
  'prerelease-identifier': {
    description:
      'Prerelease identifier, such as `alpha`, `beta`, or `rc`.\nThis input enables `prerelease`.\n',
    required: false,
    default: '',
  },
  'include-pre-releases': {
    description:
      'Includes prereleases when Release Drafter selects the last published release.\nThis input has no effect when `prerelease` is `true`. Default: `false`.\n',
    required: false,
    default: '',
  },
  commitish: {
    description:
      'Release target. Use a branch, commit SHA, fully qualified tag, or pull request ref.\nRelease Drafter resolves tag and pull request refs to commit SHAs.\nA pull request merge ref forces dry-run mode because its merge commit is temporary.\nDefault: the workflow branch.\n',
    required: false,
    default: '',
  },
  header: {
    description: 'Text to add before the template body.\n',
    required: false,
    default: '',
  },
  footer: {
    description: 'Text to add after the template body.\n',
    required: false,
    default: '',
  },
  'dry-run': {
    description:
      'Prevents write operations. The action logs the proposed release operation.\n',
    required: false,
    default: '',
  },
  'filter-by-range': {
    description: 'Filter releases whose tag names satisfy this SemVer range.\n',
    required: false,
    default: '',
  },
  files: {
    description:
      'Newline-separated glob patterns of files to upload as release assets.\nAn existing asset with the same name is replaced.\n',
    required: false,
    default: '',
  },
  'if-no-files-found': {
    description:
      "The desired behavior if a pattern in `files` matches no files.\nValid options: 'warn', 'error', 'ignore'. Default: 'warn'.\n",
    required: false,
    default: 'warn',
  },
})

const drafterOutputs = defineActionOutputs<typeof drafterOutputNames>()({
  id: { description: 'The ID of the release that was created or updated.' },
  name: { description: 'The name of the release.' },
  tag_name: {
    description: 'The name of the tag associated with the release.',
  },
  body: { description: 'The body of the drafted release.' },
  labels: {
    description:
      'A JSON array of unique, sorted labels matched by configuration conditions on included merged pull requests and issues. Empty results are [].',
  },
  pull_requests: {
    description:
      'A JSON array of unique, sorted numbers of included merged pull requests. Empty results are [].',
  },
  issues: {
    description:
      'A JSON array of unique, sorted numbers of included same-repository issues. Empty results are [].',
  },
  html_url: {
    description: 'The URL for viewing the release.',
  },
  upload_url: {
    description: 'The URL for uploading release assets.',
  },
  major_version: {
    description: 'The major component of the resolved version.',
  },
  minor_version: {
    description: 'The minor component of the resolved version.',
  },
  patch_version: {
    description: 'The patch component of the resolved version.',
  },
  resolved_version: {
    description: 'The resolved version number.',
  },
})

const autolabelerInputs = defineActionInputs<AutolabelerActionInput>()({
  token: tokenInput('GitHub API requests'),
  'config-name': configNameInput('Autolabeler'),
  'dry-run': {
    description:
      'Prevents label updates. The action logs the labels that it would add.\n',
    required: false,
    default: '',
  },
  'pr-number': {
    description:
      'Pull request number to label. Fetches the pull request from GitHub instead of reading the event payload, allowing use on events such as `workflow_run` and `workflow_dispatch`.\n',
    required: false,
    default: '',
  },
})

const autolabelerOutputs = defineActionOutputs<typeof autolabelerOutputNames>()(
  {
    number: { description: 'The pull request number that was evaluated.' },
    labels: {
      description:
        'A comma-separated list of labels matched by the configuration.',
    },
  },
)

const checkPrInputs = defineActionInputs<CheckPrActionInput>()({
  'config-name': configNameInput('Release Drafter'),
  token: tokenInput('configuration reads'),
})

const checkPrOutputs = defineActionOutputs<typeof checkPrOutputNames>()({
  labels: {
    description:
      'A JSON array of unique, sorted PR labels matched by base-configuration conditions under Check PR validation rules, including prefilter matches for skipped PRs. Empty results are [].',
  },
})

const commentInputs = defineActionInputs<CommentActionInput>()({
  token: tokenInput('GitHub API requests'),
  'pull-requests': {
    description:
      "A JSON array of included pull request numbers, typically passed from Release Drafter's `pull_requests` output, used to discover closing issues when `issues` is omitted. Defaults to `[]`.\n",
    required: false,
    default: '[]',
  },
  issues: {
    description:
      "Optional JSON array of same-repository issue numbers, typically passed from Release Drafter's `issues` output when `use-linked-issues: true` or `include-issues: true` is enabled. When provided (including `[]`), skips GraphQL `closingIssuesReferences` discovery and validates each supplied issue as closed via REST.\n",
    required: false,
    default: '',
  },
  'tag-name': {
    description:
      "The published release tag name, typically passed from Release Drafter's `tag_name` output.\n",
    required: true,
  },
  'release-url': {
    description:
      "The release URL used to format `$RELEASE_LINK` and `$RELEASE_URL`, typically passed from Release Drafter's `html_url` output.\n",
    required: false,
    default: '',
  },
  'comment-template': {
    description:
      'Markdown template for resolved issue comments. Supports `$TAG_NAME`, `$RELEASE_URL`, and `$RELEASE_LINK`.\n',
    required: false,
    default: '',
  },
  'dry-run': {
    description:
      'Prevents posting comments and logs the issues that would receive comments.\n',
    required: false,
    default: '',
  },
})

const commentOutputs = defineActionOutputs<typeof commentOutputNames>()({
  resolved_issues: {
    description:
      'A JSON array of unique, sorted same-repository closed issue numbers resolved from explicit `issues` input or GraphQL `closingIssuesReferences`. Empty results are [].',
  },
  commented_issues: {
    description:
      'A JSON array of unique, sorted issue numbers commented on during this run. Empty results are [].',
  },
  skipped_issues: {
    description:
      'A JSON array of unique, sorted issue numbers skipped because a release comment already existed. Empty results are [].',
  },
})

export const actionManifests = {
  drafter: {
    paths: ['action.yml', 'drafter/action.yml'],
    inputs: drafterInputs,
    outputs: drafterOutputs,
  },
  autolabeler: {
    paths: ['autolabeler/action.yml'],
    inputs: autolabelerInputs,
    outputs: autolabelerOutputs,
  },
  checkPr: {
    paths: ['check-pr/action.yml'],
    inputs: checkPrInputs,
    outputs: checkPrOutputs,
  },
  comment: {
    paths: ['comment/action.yml'],
    inputs: commentInputs,
    outputs: commentOutputs,
  },
} as const
