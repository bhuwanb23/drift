/**
 * Test double for @devvit/web/client — the ui-verify harness bundles for
 * plain node, where the real Devvit client runtime does not exist.
 * The real module is only ever imported by components under test
 * (MutationVote reads context.username for the tally context line and
 * the vote POST); everything else talks to context through App/useDevvit.
 */
export const context = {
  username: 'testplayer',
  postId: '',
  subredditName: 'drift_v2_dev2',
};

export const showLoginPrompt = (): void => {
  /* no-op in tests */
};
