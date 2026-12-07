export { botfence, type Fence, type FenceOptions, type NodeRequest, type NodeResponse } from './fence.js';
export { BOTS, UNKNOWN_BOT } from './bots.js';
export { detectBot, isBot, findBot } from './detect.js';
export {
  parseRobots,
  isAllowed,
  rulesFor,
  auditRobots,
  type ParsedRobots,
  type RobotsGroup,
  type RobotsRule,
  type RobotsOptions,
  type AuditEntry,
} from './robots.js';
export {
  verifyBot,
  createVerifier,
  parseRanges,
  RANGE_URLS,
  type Verdict,
  type Verifier,
  type VerifierOptions,
} from './verify.js';
export { parseIp, parseCidr, inCidr, isPrivateIp, type Ip, type Cidr } from './ip.js';
export {
  CATEGORIES,
  CATEGORY_LABELS,
  GROUPS,
  type Bot,
  type Category,
  type CheckResult,
  type RangeSource,
} from './types.js';
export { botfence as default } from './fence.js';
