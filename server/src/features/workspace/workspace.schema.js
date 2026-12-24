import { z } from 'zod';
import { objectId } from '../../shared/utils/zodHelpers.js';

export const createSchema = z.object({
    body: z.object({
        name: z.string({ error: 'Workspace name is required' })
            .trim()
            .min(2, 'Name must be at least 2 characters')
            .max(50, 'Name too long'),

        description: z.string().max(200).optional().default(''),
    }),
});

export const updateWorkspaceSchema = z.object({
    params: z.object({
        workspaceId: objectId,
    }),

    body: z.object({
        name: z.string().trim().min(2).max(50).optional(),
        description: z.string().max(200).optional(),
    }),
});


export const inviteMemberSchema = z.object({
    params: z.object({
        workspaceId: objectId,
    }),
    body: z.object({
        email: z.string().email('Invalid email address').toLowerCase(),
        role: z.enum(['admin', 'member']).default('member'),
    }),
});


export const updateMemberRoleSchema = z.object({
    params: z.object({
        workspaceId: objectId,
        memberId: objectId,
    }),
    body: z.object({
        role: z.enum(['admin', 'member']),
    }),
});

// DELETE /members/:memberId has no body, so it needs its own schema (it used to
// reuse updateMemberRoleSchema, which demanded a `role` and made every removal 400).
export const removeMemberSchema = z.object({
    params: z.object({
        workspaceId: objectId,
        memberId: objectId,
    }),
});

export const workspaceParamsSchema = z.object({
    params: z.object({
        workspaceId: objectId,
    }),
});
