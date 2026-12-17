import { z } from 'zod';
import { OrganizationRole, Priority, ProjectStatus, TaskStatus } from '@ai-os/shared-types';

export const registerSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
  fullName: z.string().min(2, 'Full name is required').max(120),
  jobTitle: z.string().max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
});

export const createOrganizationSchema = z.object({
  name: z.string().min(2, 'Organization name must be at least 2 characters').max(120),
  description: z.string().max(1000).optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().email('Valid email is required'),
  role: z.nativeEnum(OrganizationRole).default(OrganizationRole.MEMBER),
});

export const createProjectSchema = z.object({
  name: z.string().min(2, 'Project name is required').max(160),
  description: z.string().max(5000).optional(),
  status: z.nativeEnum(ProjectStatus).default(ProjectStatus.PLANNED),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  startDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
});

export const createTaskSchema = z.object({
  title: z.string().min(2, 'Task title is required').max(200),
  description: z.string().max(10000).optional(),
  assigneeId: z.string().uuid().optional().nullable(),
  parentTaskId: z.string().uuid().optional().nullable(),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  status: z.nativeEnum(TaskStatus).default(TaskStatus.TODO),
  startDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  estimatedEffortHours: z.number().min(0).max(5000).optional().nullable(),
});

export const aiSubtaskDraftSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().default(''),
  estimatedHours: z.number().min(0.5).max(500).default(2),
});

export const aiTaskDraftSchema = z.object({
  tempId: z.string().min(1).max(64),
  title: z.string().min(2).max(200),
  description: z.string().max(4000).default(''),
  milestoneTitle: z.string().max(200).optional(),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  estimatedHours: z.number().min(0.5).max(1000).default(8),
  startDayOffset: z.number().int().min(0).max(730).default(0),
  dueDayOffset: z.number().int().min(0).max(730).default(5),
  subtasks: z.array(aiSubtaskDraftSchema).default([]),
  dependsOnTempIds: z.array(z.string()).default([]),
});

export const aiMilestoneDraftSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).default(''),
  dueDayOffset: z.number().int().min(1).max(730).default(7),
});

export const aiProjectPlanSchema = z.object({
  projectTitle: z.string().min(2).max(200),
  summary: z.string().min(5).max(4000),
  requirements: z.array(z.string().min(1)).min(1),
  milestones: z.array(aiMilestoneDraftSchema).min(1),
  tasks: z.array(aiTaskDraftSchema).min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type AiProjectPlanValidated = z.infer<typeof aiProjectPlanSchema>;
