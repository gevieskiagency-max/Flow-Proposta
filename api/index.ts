import type { IncomingMessage, ServerResponse } from 'node:http';
import { getApiApp } from '../server/app.ts';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApiApp();

  return new Promise<void>((resolve, reject) => {
    res.once('finish', () => resolve());
    res.once('close', () => resolve());

    app(
      req as Parameters<typeof app>[0],
      res as Parameters<typeof app>[1],
      (err?: unknown) => {
        if (err) {
          reject(err);
          return;
        }
        if (!res.writableEnded) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Rota de API não encontrada.' }));
        }
        resolve();
      }
    );
  });
}
