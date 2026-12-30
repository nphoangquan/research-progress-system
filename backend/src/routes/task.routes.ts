import { Router } from 'express';
import {
  createTask,
  getTasks,
  getTaskById,
  updateTask,
  deleteTask,
  submitTask,
} from '../controllers/task.controller';
import { getToday } from '../controllers/today.controller';
import { decideExtension, requestExtension } from '../controllers/extension.controller';
import {
  createTaskGrade,
  getTaskGrade,
  updateTaskGrade,
} from '../controllers/taskGrade.controller';
import {
  getTaskLabels,
  addLabelToTask,
  removeLabelFromTask,
} from '../controllers/label.controller';
import { verifyToken, requireLecturer } from '../middleware/auth.middleware';
import {
  uploadMultiple,
  handleUploadError,
  cleanupFilesAfterResponse,
} from '../middleware/upload.middleware';
import { validate, taskSchemas } from '../middleware/validation.middleware';

const router = Router();

// All task routes require authentication
router.use(verifyToken);

/**
 * @route   POST /api/tasks
 * @desc    Create a new task
 * @access  Private (Project member)
 * @body    { projectId, title, description, assigneeId, priority?, dueDate? }
 */
router.post('/', validate(taskSchemas.create), createTask);

/**
 * @route   GET /api/tasks
 * @desc    Get tasks for a project
 * @access  Private (Project member)
 * @query   { projectId?, queue?: sent_back | due_soon | overdue | to_review, ... }
 */
router.get('/', getTasks);

/**
 * @route   GET /api/tasks/today
 * @desc    Home page: work to hand in (student) or to review (lecturer, admin)
 * @access  Private
 */
router.get('/today', getToday);

/**
 * @route   POST /api/tasks/submit
 * @desc    Submit work for lecturer review; needs content or files
 * @access  Private (Student)
 * @body    { taskId, content?, files? }
 */
router.post(
  '/submit',
  uploadMultiple.array('files', 10),
  handleUploadError,
  cleanupFilesAfterResponse,
  validate(taskSchemas.submit),
  submitTask,
);

/**
 * @route   POST /api/tasks/:id/extensions
 * @desc    Ask for a later due date on overdue work
 * @access  Private (Student in the project)
 * @body    { requestedDate, reason }
 */
router.post('/:id/extensions', validate(taskSchemas.requestExtension), requestExtension);

/**
 * @route   PUT /api/tasks/:id/extensions/:requestId
 * @desc    Approve (moves the due date) or reject a request
 * @access  Private (Lecturer of the project, Admin)
 * @body    { approved, response? }
 */
router.put('/:id/extensions/:requestId', validate(taskSchemas.decideExtension), decideExtension);

/**
 * @route   GET /api/tasks/:taskId/grade
 * @desc    Get grade info for a task
 * @access  Private (Project member)
 */
router.get('/:taskId/grade', getTaskGrade);

/**
 * @route   POST /api/tasks/:taskId/grade
 * @desc    Create grade for a task
 * @access  Private (Lecturer/Admin)
 */
router.post('/:taskId/grade', validate(taskSchemas.grade), createTaskGrade);

/**
 * @route   PUT /api/tasks/:taskId/grade
 * @desc    Update grade for a task
 * @access  Private (Lecturer/Admin)
 */
router.put('/:taskId/grade', validate(taskSchemas.grade), updateTaskGrade);

/**
 * @route   GET /api/tasks/:taskId/labels
 * @desc    Get labels for a specific task
 * @access  Private (Project member)
 */
router.get('/:taskId/labels', getTaskLabels);

/**
 * @route   POST /api/tasks/:taskId/labels
 * @desc    Add a label to a task
 * @access  Private (Project member)
 * @body    { labelId }
 */
router.post('/:taskId/labels', addLabelToTask);

/**
 * @route   DELETE /api/tasks/:taskId/labels/:labelId
 * @desc    Remove a label from a task
 * @access  Private (Project member)
 */
router.delete('/:taskId/labels/:labelId', removeLabelFromTask);

/**
 * @route   GET /api/tasks/:id
 * @desc    Get task by ID
 * @access  Private (Project member)
 */
router.get('/:id', getTaskById);

/**
 * @route   PUT /api/tasks/:id
 * @desc    Update task
 * @access  Private (Project member; students may only change status, not approve)
 * @body    { title?, description?, status?, priority?, dueDate?, assigneeId?, feedback? }
 *          feedback is kept on the submission when it is sent back
 */
router.put('/:id', validate(taskSchemas.update), updateTask);

/**
 * @route   DELETE /api/tasks/:id
 * @desc    Delete task
 * @access  Private (Admin, Lecturer)
 */
router.delete('/:id', requireLecturer, deleteTask);

export default router;
