import express from 'express';
import session from 'express-session';
import { dbGet, dbAll, dbRun } from './database.js';
import { GUILD_ID } from './config.js';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let botRef = null;

export function startDashboard(bot) {
  botRef = bot;
  const app = express();
  const DASHBOARD_KEY = process.env.DASHBOARD_KEY;

  if (!DASHBOARD_KEY) {
    console.error('[Dashboard] DASHBOARD_KEY environment variable is not set. Dashboard disabled.');
    return;
  }

  app.get('/health', (req, res) => res.status(200).send('OK'));

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use(session({
    secret: crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: 'lax'
    }
  }));

  app.use(express.static(path.join(__dirname, '..', 'dashboard', 'public')));

  app.post('/api/login', (req, res) => {
    const { password } = req.body;
    if (password === DASHBOARD_KEY) {
      req.session.authenticated = true;
      return res.json({ success: true });
    }
    return res.status(401).json({ success: false, error: 'Invalid password' });
  });

  app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
  });

  app.get('/api/auth-check', (req, res) => {
    res.json({ authenticated: !!req.session.authenticated });
  });

  function authMiddleware(req, res, next) {
    if (req.session.authenticated) return next();
    return res.status(401).json({ error: 'Not authenticated' });
  }

  app.use('/api', (req, res, next) => {
    if (req.path === '/login' || req.path === '/logout' || req.path === '/auth-check') return next();
    return authMiddleware(req, res, next);
  });

  app.get('/api/stats', async (req, res) => {
    try {
      const guild = botRef.guilds.cache.get(GUILD_ID);
      const totalMembers = guild ? guild.memberCount : 0;

      const openTickets = await dbGet("SELECT COUNT(*) as count FROM tickets WHERE status = 'open'");
      const activeShifts = await dbGet("SELECT COUNT(*) as count FROM shifts WHERE end_time IS NULL");
      const pendingLoas = await dbGet("SELECT COUNT(*) as count FROM loa_requests WHERE status = 'pending'");
      const pendingApps = await dbGet("SELECT COUNT(*) as count FROM applications WHERE status = 'pending'");

      res.json({
        totalMembers,
        openTickets: openTickets?.count || 0,
        activeShifts: activeShifts?.count || 0,
        pendingLoas: pendingLoas?.count || 0,
        pendingApps: pendingApps?.count || 0
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch stats' });
    }
  });

  app.get('/api/shifts', async (req, res) => {
    try {
      const { filter, user_id } = req.query;
      let sql = "SELECT * FROM shifts";
      const params = [];
      const conditions = [];

      if (filter === 'active') {
        conditions.push("end_time IS NULL");
      } else if (filter === 'history' || filter === 'ended') {
        conditions.push("end_time IS NOT NULL");
      }

      if (user_id) {
        conditions.push("user_id = ?");
        params.push(user_id);
      }

      if (conditions.length > 0) {
        sql += " WHERE " + conditions.join(" AND ");
      }

      sql += " ORDER BY start_time DESC LIMIT 100";

      const shifts = await dbAll(sql, params);
      res.json(shifts);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch shifts' });
    }
  });

  app.get('/api/shifts/leaderboard', async (req, res) => {
    try {
      const { period } = req.query;
      let sql;
      const params = [];

      const now = new Date();
      if (period === 'weekly') {
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - now.getDay());
        weekStart.setHours(0, 0, 0, 0);
        sql = "SELECT user_id, SUM(total_seconds) as total_seconds, COUNT(*) as shift_count FROM shifts WHERE end_time IS NOT NULL AND start_time >= ? GROUP BY user_id ORDER BY total_seconds DESC LIMIT 25";
        params.push(weekStart.toISOString());
      } else if (period === 'monthly') {
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        sql = "SELECT user_id, SUM(total_seconds) as total_seconds, COUNT(*) as shift_count FROM shifts WHERE end_time IS NOT NULL AND start_time >= ? GROUP BY user_id ORDER BY total_seconds DESC LIMIT 25";
        params.push(monthStart.toISOString());
      } else {
        sql = "SELECT user_id, SUM(total_seconds) as total_seconds, COUNT(*) as shift_count FROM shifts WHERE end_time IS NOT NULL GROUP BY user_id ORDER BY total_seconds DESC LIMIT 25";
      }

      const rows = await dbAll(sql, params);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch shift leaderboard' });
    }
  });

  app.get('/api/loa', async (req, res) => {
    try {
      const { status } = req.query;
      let sql = "SELECT * FROM loa_requests";
      const params = [];

      if (status) {
        sql += " WHERE status = ?";
        params.push(status);
      }

      sql += " ORDER BY timestamp DESC LIMIT 100";

      const requests = await dbAll(sql, params);
      res.json(requests);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch LOA requests' });
    }
  });

  app.post('/api/loa/:id/approve', async (req, res) => {
    try {
      const { id } = req.params;
      const request = await dbGet("SELECT * FROM loa_requests WHERE id = ?", [id]);
      if (!request) return res.status(404).json({ error: 'LOA request not found' });
      if (request.status !== 'pending') return res.status(400).json({ error: `Already ${request.status}` });

      await dbRun("UPDATE loa_requests SET status = 'approved', reviewed_by = 'dashboard' WHERE id = ?", [id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to approve LOA request' });
    }
  });

  app.post('/api/loa/:id/deny', async (req, res) => {
    try {
      const { id } = req.params;
      const { reason } = req.body;
      const request = await dbGet("SELECT * FROM loa_requests WHERE id = ?", [id]);
      if (!request) return res.status(404).json({ error: 'LOA request not found' });
      if (request.status !== 'pending') return res.status(400).json({ error: `Already ${request.status}` });

      await dbRun("UPDATE loa_requests SET status = 'denied', reviewed_by = ? WHERE id = ?", [reason ? `dashboard: ${reason}` : 'dashboard', id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to deny LOA request' });
    }
  });

  app.get('/api/applications', async (req, res) => {
    try {
      const { status } = req.query;
      let sql = "SELECT * FROM applications";
      const params = [];

      if (status) {
        sql += " WHERE status = ?";
        params.push(status);
      }

      sql += " ORDER BY timestamp DESC LIMIT 100";

      const apps = await dbAll(sql, params);
      const parsed = apps.map(a => {
        if (typeof a.answers === 'string') {
          try { a.answers = JSON.parse(a.answers); } catch {}
        }
        return a;
      });
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch applications' });
    }
  });

  app.post('/api/applications/:id/approve', async (req, res) => {
    try {
      const { id } = req.params;
      const app = await dbGet("SELECT * FROM applications WHERE id = ?", [id]);
      if (!app) return res.status(404).json({ error: 'Application not found' });
      if (app.status !== 'pending') return res.status(400).json({ error: `Already ${app.status}` });

      await dbRun("UPDATE applications SET status = 'approved', reviewed_by = 'dashboard', review_reason = 'Approved via dashboard' WHERE id = ?", [id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to approve application' });
    }
  });

  app.post('/api/applications/:id/deny', async (req, res) => {
    try {
      const { id } = req.params;
      const { reason } = req.body;
      const app = await dbGet("SELECT * FROM applications WHERE id = ?", [id]);
      if (!app) return res.status(404).json({ error: 'Application not found' });
      if (app.status !== 'pending') return res.status(400).json({ error: `Already ${app.status}` });

      await dbRun("UPDATE applications SET status = 'denied', reviewed_by = 'dashboard', review_reason = ? WHERE id = ?", [reason || 'Denied via dashboard', id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to deny application' });
    }
  });

  app.get('/api/points', async (req, res) => {
    try {
      const rows = await dbAll(
        "SELECT user_id, SUM(points) as total_points FROM points GROUP BY user_id ORDER BY total_points DESC LIMIT 100"
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch points' });
    }
  });

  app.get('/api/logging', async (req, res) => {
    try {
      const channels = await dbAll("SELECT * FROM log_channels ORDER BY category");
      res.json(channels);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch logging config' });
    }
  });

  app.get('/api/antiraid', async (req, res) => {
    try {
      const settings = await dbGet("SELECT * FROM antiraid_settings LIMIT 1");
      res.json(settings || { enabled: 0, join_threshold: 10, time_window: 15, auto_kick: 0, cooldown: 5 });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch anti-raid settings' });
    }
  });

  app.get('/api/cases', async (req, res) => {
    try {
      const { type, user_id } = req.query;
      let sql = "SELECT * FROM cases";
      const params = [];
      const conditions = [];

      if (type) {
        conditions.push("type = ?");
        params.push(type.toUpperCase());
      }
      if (user_id) {
        conditions.push("target_id = ?");
        params.push(user_id);
      }

      if (conditions.length > 0) {
        sql += " WHERE " + conditions.join(" AND ");
      }

      sql += " ORDER BY case_id DESC LIMIT 100";

      const cases = await dbAll(sql, params);
      res.json(cases);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch cases' });
    }
  });

  app.get('/api/modlogs', async (req, res) => {
    try {
      const logs = await dbAll("SELECT * FROM modlogs ORDER BY timestamp DESC LIMIT 100");
      res.json(logs);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch mod logs' });
    }
  });

  app.get('/api/tickets', async (req, res) => {
    try {
      const { status } = req.query;
      let sql = "SELECT * FROM tickets";
      const params = [];

      if (status) {
        sql += " WHERE status = ?";
        params.push(status);
      }

      sql += " ORDER BY created_at DESC LIMIT 100";

      const tickets = await dbAll(sql, params);
      res.json(tickets);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch tickets' });
    }
  });

  app.get('/api/levels/leaderboard', async (req, res) => {
    try {
      const rows = await dbAll("SELECT * FROM levels ORDER BY xp DESC LIMIT 50");
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
  });

  app.get('/{*path}', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'dashboard', 'public', 'index.html'));
  });

  app.listen(5000, '0.0.0.0', () => {
    console.log('[Dashboard] Running on http://0.0.0.0:5000');
  });
}
