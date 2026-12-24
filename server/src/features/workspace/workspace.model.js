import mongoose from 'mongoose';

const memberSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    role: {
        type: String,
        enum: ['owner', 'admin', 'member'],
        default: 'member',
    },
    joinedAt: {
        type: Date,
        default: Date.now,
    },
}, { _id: false });

const workspaceSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Workspace name is required'],
        trim: true,
        maxlength: [50, 'Name cannot exceed 50 characters'],
    },
    slug: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
    },
    description: {
        type: String,
        maxlength: [200, 'Description too long'],
        default: '',
    },
    logo: {
        type: String,
        default: null,
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
    },
    members: [memberSchema],
},
    { timestamps: true },
);

// Finding all workspaces this user belongs to
workspaceSchema.index({ 'members.userId': 1 });

// `userId` may be an ObjectId, or a populated user document (or null when the
// referenced user was deleted) — normalise before comparing.
function memberIdOf(member) {
  const ref = member.userId;
  if (!ref) return null;
  return (ref._id ?? ref).toString();
}

workspaceSchema.methods.getMemberRole = function (userId) {
  const target = userId.toString();
  const member = this.members.find((m) => memberIdOf(m) === target);
  return member?.role ?? null;
};

workspaceSchema.methods.isMember = function (userId) {
  const target = userId.toString();
  return this.members.some((m) => memberIdOf(m) === target);
};

export const Workspace = mongoose.model('Workspace', workspaceSchema);
