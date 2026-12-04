
require("dotenv").config();

const express = require("express");
const http = require("http");
const cors = require("cors");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const connectDB = require("./config/db");
const User = require("./models/User");
const Project = require("./models/Project");

const app = express();
const server = http.createServer(app);

app.use(cors({
    origin: process.env.CLIENT_URL,
    credentials: true
}));

app.use(express.json());

app.get("/", (req, res) => {
    res.send("Project Management Backend is running successfully!");
});

const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_URL,
        methods: ["GET", "POST", "PUT", "DELETE"],
        credentials: true
    }
});

app.set("io", io);

// ROUTES
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/projects", require("./routes/projectRoutes"));
app.use("/api", require("./routes/taskRoutes"));
app.use("/api/activities", require("./routes/activityRoutes"));

// SOCKET AUTHENTICATION
io.use(async (socket, next) => {
    try {
        const token = socket.handshake.auth.token;

        if (!token) {
            return next(new Error("Authentication required"));
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const user = await User.findById(decoded.id).select("-password");

        if (!user) {
            return next(new Error("User not found"));
        }

        socket.user = user;
        next();

    } catch (error) {
        next(new Error("Invalid socket token"));
    }
});

// ONLINE USERS
const onlineUsers = new Map();

const getOnlineMembers = async (projectId) => {
    const project = await Project.findById(projectId)
        .populate("members", "name email");

    if (!project) return [];

    return project.members
        .filter(member => onlineUsers.has(member._id.toString()))
        .map(member => ({
            id: member._id,
            name: member.name,
            email: member.email
        }));
};

const broadcastOnlineUsers = async (projectId) => {
    const members = await getOnlineMembers(projectId);

    io.to(projectId).emit("onlineUsers", members);
};

io.on("connection", (socket) => {

    console.log(socket.user.name + " connected");

    const userId = socket.user._id.toString();

    // Keep multiple tabs/devices for one user
    if (!onlineUsers.has(userId)) {
        onlineUsers.set(userId, new Set());
    }

    onlineUsers.get(userId).add(socket.id);

    socket.join(`user:${userId}`);

    // JOIN PROJECT
    socket.on("joinProject", async (projectId, callback) => {
        try {
            if (!mongoose.isValidObjectId(projectId)) {
                return callback?.({ error: "Invalid project ID" });
            }

            const project = await Project.findById(projectId);

            if (!project) {
                return callback?.({ error: "Project not found" });
            }

            const isMember = project.members.some(
                id => id.toString() === userId
            );

            if (!isMember) {
                return callback?.({ error: "Access denied" });
            }

            socket.join(projectId);

            await broadcastOnlineUsers(projectId);

            callback?.({ success: true });

        } catch (error) {
            callback?.({ error: "Unable to join project" });
        }
    });

    // LEAVE PROJECT
    socket.on("leaveProject", async (projectId) => {
        socket.leave(projectId);
        await broadcastOnlineUsers(projectId);
    });

    // DISCONNECT
    socket.on("disconnect", async () => {
        const sockets = onlineUsers.get(userId);

        if (sockets) {
            sockets.delete(socket.id);

            if (sockets.size === 0) {
                onlineUsers.delete(userId);
            }
        }

        for (const room of socket.rooms) {
            if (mongoose.isValidObjectId(room)) {
                await broadcastOnlineUsers(room);
            }
        }

        console.log(socket.user.name + " disconnected");
    });
});

// START SERVER
const PORT = process.env.PORT || 5000;

connectDB().then(() => {
    server.listen(PORT,"0.0.0.0", () => {
        console.log(`Server running on port ${PORT}`);
    });
});