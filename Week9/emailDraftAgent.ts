export async function emailDraftAgent(
  content: string
): Promise<string> {
  const existingEmail = content.indexOf("Subject:");

  if (existingEmail !== -1) {
    return content.slice(existingEmail).trim();
  }

  const date = new Date().toLocaleDateString("en-US");

  return `
Subject: Property and Market Summary

Hello,

I wanted to share the following property and market information with you.

${content}

Please let me know if you have any questions or would like to discuss these findings further.

Best regards,
IDX Exchange Team

Prepared on: ${date}
`.trim();
}
