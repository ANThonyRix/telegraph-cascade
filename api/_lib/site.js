// SPDX-License-Identifier: Apache-2.0
// This deployment's own address: the one setting for it (CASCADE_SITE_URL, https). It is sent in the user-agent
// to miners and data sources so their operators can see who is asking. Without it, the repository is named.
export const siteUrl = (env = process.env) => {
  const value = String(env.CASCADE_SITE_URL || "").trim().replace(/\/+$/, "");
  return /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/.test(value) ? value : "https://github.com/ace-coderr/telegraph-cascade";
};
