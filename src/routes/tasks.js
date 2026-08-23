/**
 * Task CRUD routes — mounted at /api/tasks (all require a valid Entra token).
 *
 * Every write records who did it (from the token's claims), which is a nice
 * demonstration of how Azure AD user identity flows into your database.
 */
const express = require('express');
const crypto = require('crypto');
const { query, sql } = require('../config/db');
const { trackEvent } = require('../config/appinsights');

const router = express.Router();

const ALLOWED_STATUS = ['Pending', 'InProgress', 'Completed'];
const ALLOWED_PRIORITY = ['Low', 'Medium', 'High'];

const COLUMNS = 'Id, Title, Description, Status, Priority, CreatedBy, CreatedAt, UpdatedAt';

/** Convert a raw mssql row into a clean JSON object. */
function mapRow(row) {
  return {
    id: row.Id,
    title: row.Title,
    description: row.Description,
    status: row.Status,
    priority: row.Priority,
    createdBy: row.CreatedBy,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  };
}

async function findTask(id) {
  const result = await query(`SELECT ${COLUMNS} FROM dbo.Tasks WHERE Id = @id`, [
    { name: 'id', type: sql.UniqueIdentifier, value: id },
  ]);
  return result.recordset[0] ? mapRow(result.recordset[0]) : null;
}

// GET /api/tasks — list all tasks, newest first
router.get('/', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT ${COLUMNS} FROM dbo.Tasks ORDER BY CreatedAt DESC`
    );
    res.json(result.recordset.map(mapRow));
  } catch (err) {
    next(err);
  }
});

// GET /api/tasks/:id — fetch a single task
router.get('/:id', async (req, res, next) => {
  try {
    const task = await findTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    res.json(task);
  } catch (err) {
    next(err);
  }
});

// POST /api/tasks — create a task
router.post('/', async (req, res, next) => {
  try {
    const { title, description, status, priority } = req.body || {};

    if (!title || !title.trim()) {
      return res.status(400).json({ error: '`title` is required.' });
    }
    const st = status || 'Pending';
    const pr = priority || 'Medium';
    if (!ALLOWED_STATUS.includes(st)) {
      return res.status(400).json({ error: `status must be one of: ${ALLOWED_STATUS.join(', ')}` });
    }
    if (!ALLOWED_PRIORITY.includes(pr)) {
      return res.status(400).json({ error: `priority must be one of: ${ALLOWED_PRIORITY.join(', ')}` });
    }

    const id = crypto.randomUUID();

    await query(
      `INSERT INTO dbo.Tasks (Id, Title, Description, Status, Priority, CreatedBy, CreatedByOid)
       VALUES (@id, @title, @description, @status, @priority, @createdBy, @createdByOid)`,
      [
        { name: 'id', type: sql.UniqueIdentifier, value: id },
        { name: 'title', type: sql.NVarChar(200), value: title.trim() },
        { name: 'description', type: sql.NVarChar(1000), value: description || null },
        { name: 'status', type: sql.NVarChar(20), value: st },
        { name: 'priority', type: sql.NVarChar(10), value: pr },
        { name: 'createdBy', type: sql.NVarChar(200), value: req.auth?.name || req.auth?.username || 'unknown' },
        { name: 'createdByOid', type: sql.NVarChar(100), value: req.auth?.oid || null },
      ]
    );

    const task = await findTask(id);
    trackEvent('TaskCreated', {
      id,
      user: req.auth?.username || 'unknown',
      priority: pr,
    });
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
});

// PUT /api/tasks/:id — update any subset of fields
router.put('/:id', async (req, res, next) => {
  try {
    const current = await findTask(req.params.id);
    if (!current) return res.status(404).json({ error: 'Task not found.' });

    const title = (req.body.title ?? current.title).trim();
    const description = req.body.description !== undefined ? req.body.description : current.description;
    const status = req.body.status ?? current.status;
    const priority = req.body.priority ?? current.priority;

    if (!title) return res.status(400).json({ error: '`title` cannot be empty.' });
    if (!ALLOWED_STATUS.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${ALLOWED_STATUS.join(', ')}` });
    }
    if (!ALLOWED_PRIORITY.includes(priority)) {
      return res.status(400).json({ error: `priority must be one of: ${ALLOWED_PRIORITY.join(', ')}` });
    }

    await query(
      `UPDATE dbo.Tasks
       SET Title = @title, Description = @description, Status = @status,
           Priority = @priority, UpdatedAt = SYSUTCDATETIME()
       WHERE Id = @id`,
      [
        { name: 'id', type: sql.UniqueIdentifier, value: req.params.id },
        { name: 'title', type: sql.NVarChar(200), value: title },
        { name: 'description', type: sql.NVarChar(1000), value: description },
        { name: 'status', type: sql.NVarChar(20), value: status },
        { name: 'priority', type: sql.NVarChar(10), value: priority },
      ]
    );

    const updated = await findTask(req.params.id);
    trackEvent('TaskUpdated', { id: req.params.id, status });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/tasks/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await query(`DELETE FROM dbo.Tasks WHERE Id = @id`, [
      { name: 'id', type: sql.UniqueIdentifier, value: req.params.id },
    ]);
    if (!result.rowsAffected[0]) {
      return res.status(404).json({ error: 'Task not found.' });
    }
    trackEvent('TaskDeleted', { id: req.params.id });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
