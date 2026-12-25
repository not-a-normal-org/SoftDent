import "server-only";
import nodemailer from "nodemailer";

// Outgoing mail, through the clinic's own Gmail with an app password (an ordinary
// password is refused by Google). SMTP_HOST and SMTP_PORT are only for another provider
// or a test server.
const host = () => process.env.SMTP_HOST || "smtp.gmail.com";
const port = () => Number(process.env.SMTP_PORT) || 465;

export const emailConfigured = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASSWORD);

export async function sendEmail(m: { to: string; subject: string; text: string; html: string }) {
  const secure = port() === 465;
  const transport = nodemailer.createTransport({
    host: host(), port: port(), secure,
    // never a password or a reset link in the clear, except to a test server on this machine
    requireTLS: !secure && host() !== "localhost",
    // Google shows app passwords in groups of four; the spaces are not part of it
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD?.replace(/\s/g, "") },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  await transport.sendMail({ from: { name: "NextDent", address: process.env.SMTP_USER! }, ...m });
}
