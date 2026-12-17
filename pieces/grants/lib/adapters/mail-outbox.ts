/**
 * The mail port. A piece can't call another piece, so nothing is sent from
 * here. Each mail is kept, the Remind action returns the list as its
 * output, and the workflow's next step, the SMTP piece's, sends each one.
 *
 * The mail server's sign-in stays in the SMTP piece's own connection. This
 * piece never sees it.
 */
import type { MailPort } from "../ports.js";

/** One mail as the SMTP piece's "send email" action takes it. */
export type OutMail = {
  from: string;
  to: string[];
  subject: string;
  body: string;
};

export type Outbox = { port: MailPort; mails: OutMail[] };

export function mailOutbox(connection: {
  mailFrom?: string | null;
  appUrl?: string | null;
}): Outbox {
  const sender = connection.mailFrom?.trim() ?? "";
  const app = connection.appUrl?.trim() ?? "";
  const mails: OutMail[] = [];
  return {
    mails,
    port: {
      send(mail) {
        if (sender === "") {
          return Promise.reject(
            new Error(
              "The reminder can't be sent: the connection names no sender. Set the reminder's sender in the grants connection.",
            ),
          );
        }
        mails.push({
          from: sender,
          to: mail.to,
          subject: mail.subject,
          // The one link a mail carries. It opens the app, not a document.
          body:
            app === ""
              ? mail.text
              : `${mail.text}\n\nOpen Grant Management: ${app}`,
        });
        return Promise.resolve();
      },
    },
  };
}
