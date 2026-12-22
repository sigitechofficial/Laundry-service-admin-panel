import { currencyPrefix } from "../../utilities/formatters";

/** Refer a friend: words and colours shared by the Referrals page and the customer card. */

export const PROGRESS_TONES = {
  joined: "neutral",
  expired: "neutral",
  ordered: "info",
  completed: "teal",
  capped: "teal",
  rewarded: "success",
  reversed: "danger",
  refunded: "danger",
  review: "warning",
  rejected: "danger",
};

export const REWARD_LABELS = {
  waiting: "Waiting for first order",
  review: "Waiting for review",
  given: "Given",
  capped: "Limit reached",
  reversed: "Taken back (refund)",
  none: "No reward",
};

export const REWARD_TONES = {
  waiting: "neutral",
  review: "warning",
  given: "success",
  capped: "info",
  reversed: "danger",
  none: "neutral",
};

export const SOURCE_LABELS = {
  signup: "At sign-up",
  checkout: "Code at checkout",
  app: "Added in the app",
  website: "Added on the website",
  link: "Invite link",
  admin: "By an admin",
};

export const EVENT_LABELS = {
  linked: "Joined with the code",
  relinked: "Code changed at sign-up",
  activated: "Email confirmed",
  approved: "Referral approved",
  rejected: "Referral rejected",
  reward_given: "Reward given to the inviter",
  reward_review: "Reward held for review",
  reward_capped: "Reward limit reached",
  reward_none: "No reward",
  reward_rejected: "Reward not approved",
  reward_reversed: "Reward taken back",
  settings_created: "Settings created",
  settings_changed: "Settings changed",
};

/** "£10.00" / "−£2.50" in the offer's currency. */
export const money = (n, symbol = "£") => {
  const v = Number(n || 0);
  return `${v < 0 ? "−" : ""}${currencyPrefix(symbol)}${Math.abs(v).toFixed(2)}`;
};

const plain = (symbol, v) => `${currencyPrefix(symbol)}${Number(v).toFixed(2).replace(/\.00$/, "")}`;

/** Same words the backend uses (services/referrals/referralRules.js friendOfferLabel). */
export function friendOfferPreview(form, symbol = "£") {
  const value = Number(form.friendDiscountValue);
  if (!(value > 0)) return "";
  let label = form.friendDiscountMode === "percent"
    ? `${String(value).replace(/\.0+$/, "")}% off your first order`
    : `${plain(symbol, value)} off your first order`;
  if (Number(form.friendMinOrder) > 0) label += ` of ${plain(symbol, form.friendMinOrder)} or more`;
  if (form.friendDiscountMode === "percent" && form.friendMaxDiscount !== "" && form.friendMaxDiscount != null && Number(form.friendMaxDiscount) > 0) {
    label += ` (up to ${plain(symbol, form.friendMaxDiscount)})`;
  }
  return label;
}
