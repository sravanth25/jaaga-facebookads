import { Router } from 'express';
import { readBody } from './bodyParser';
import { authStatus, login, logout, requireLogin } from './auth';
import { captureRouter } from './captureRouter';
import { growthRouter } from './growthRouter';
import { apiRouter } from './apiRouter';

/** The whole API. Used by both the local server and Vercel, so the two cannot drift apart. */
export const api = Router();

api.use(readBody);
api.get('/auth/status', authStatus);
api.post('/auth/login', login);
api.post('/auth/logout', logout);
api.use(captureRouter);

api.use(requireLogin); // everything below needs a login
api.use(growthRouter);
api.use(apiRouter);
api.use((_req, res) => res.status(404).json({ error: 'Route Not Found' }));
