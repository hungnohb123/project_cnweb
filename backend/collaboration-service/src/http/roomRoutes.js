import express from "express";
import axios from "axios";
import { v4 as uuidv4 } from "uuid";
import config from "../config.js";
import roomController from "../controllers/roomController.js";
import roomManager from "../websocket/roomManager.js";
import { authenticateHttp } from "../middleware/auth.js";

const router = express.Router();

/**
 * POST /api/v1/rooms
 * Create a new room
 * @deprecated This route is disabled since room creation is now handled by matching service through Kafka
 */
// router.post("/", async (req, res) => {
//   try {
//     const { questionId, userIds, programmingLanguage } = req.body;

//     if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
//       return res.status(400).json({
//         success: false,
//         error: "userIds is required and must be a non-empty array",
//       });
//     }

//     const room = await roomController.create(null, questionId, userIds, programmingLanguage);
//     res.json({
//       success: true,
//       room,
//     });
//   } catch (error) {
//     console.error("Failed to create room:", error);
//     res.status(500).json({
//       success: false,
//       error: error.message,
//     });
//   }
// });

/**
 * POST /api/v1/rooms/private
 * Create a private room for friend-invite practice
 */
router.post("/private", authenticateHttp, async (req, res) => {
  try {
    const userId = req.userId;
    const { topic, difficulty, programmingLanguage } = req.body || {};

    let questionId = null;
    try {
      const params = {};
      if (topic && topic !== "all") params.topic = topic;
      if (difficulty && difficulty !== "all") params.difficulty = difficulty;

      const qRes = await axios.get(`${config.QUESTION_SERVICE_URL}/v1/questions/pick`, {
        params,
        timeout: 5000,
      });
      questionId =
        qRes.data?.questionID != null ? String(qRes.data.questionID) : qRes.data?._id || null;
    } catch (qErr) {
      // Fallback: pick any active question if specific filter had no match
      try {
        const fallbackRes = await axios.get(`${config.QUESTION_SERVICE_URL}/v1/questions/pick`, {
          timeout: 5000,
        });
        questionId =
          fallbackRes.data?.questionID != null
            ? String(fallbackRes.data.questionID)
            : fallbackRes.data?._id || null;
      } catch (fallbackErr) {
        console.warn("Could not pick question for private room:", fallbackErr.message);
      }
    }

    const room = await roomController.create(
      null,
      questionId,
      [userId],
      programmingLanguage || "python",
    );
    await roomController.update(room.roomId, { isPrivate: true });
    room.isPrivate = true;

    res.status(201).json({
      success: true,
      room,
    });
  } catch (error) {
    console.error("Failed to create private room:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/v1/rooms/:roomId/join
 * Join an existing active room by roomId (for private room invites)
 */
router.post("/:roomId/join", authenticateHttp, async (req, res) => {
  try {
    const { roomId } = req.params;
    const userId = req.userId;

    const room = await roomController.get(roomId);
    if (!room) {
      return res.status(404).json({
        success: false,
        error: "Room not found",
      });
    }

    if (!room.isActive) {
      return res.status(400).json({
        success: false,
        error: "Room is already closed",
      });
    }

    if (!room.userIds.includes(userId)) {
      const updatedUserIds = [...room.userIds, userId];
      const updatedRoom = await roomController.update(roomId, { userIds: updatedUserIds });
      return res.json({
        success: true,
        room: updatedRoom.toObject ? updatedRoom.toObject() : updatedRoom,
      });
    }

    res.json({
      success: true,
      room,
    });
  } catch (error) {
    console.error("Failed to join room:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/v1/rooms?userId=<userId>
 * Get all rooms for a user
 */
router.get("/", async (req, res) => {
  try {
    const { userId } = req.query;
    
    if (!userId) {
      return res.status(400).json({
        success: false,
        error: "userId query parameter is required",
      });
    }
    
    const rooms = await roomController.getRoomsByUserId(userId);
    res.json({
      success: true,
      rooms,
    });
  } catch (error) {
    console.error("Failed to get rooms for user:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/v1/rooms/:roomId
 * Get room information and document content
 * Requires authentication and authorization (user must be in room)
 */
router.get("/:roomId", authenticateHttp, async (req, res) => {
  try {
    const { roomId } = req.params;
    const userId = req.userId; // Set by authenticateHttp middleware

    const room = await roomController.get(roomId);

    // Check if room exists
    if (!room) {
      return res.status(404).json({
        success: false,
        error: "Room not found",
      });
    }

    // Check if user is authorized (part of the room)
    if (!room.userIds.includes(userId)) {
      // Return 404 to maintain privacy (don't reveal room exists)
      return res.status(404).json({
        success: false,
        error: "Room not found",
      });
    }

    const documentContent = await roomController.getDocumentContent(roomId);
    res.json({
      success: true,
      room: room,
      document: {
        content: documentContent,
      },
    });
  } catch (error) {
    console.error("Failed to get room:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * PATCH /api/v1/rooms/:roomId/close
 * Close (stop) a room for collaboration
 * Requires authentication and authorization (user must be in room)
 * @deprecated This route is disabled since room closing is automated by collaboration service
 *             when no users are left in the room for a certain period
 */
// router.patch("/:roomId/close", authenticateHttp, async (req, res) => {
//   try {
//     const { roomId } = req.params;
//     const userId = req.userId; // Set by authenticateHttp middleware

//     const room = await roomController.get(roomId);

//     // Check if room exists
//     if (!room) {
//       return res.status(404).json({
//         success: false,
//         error: "Room not found",
//       });
//     }

//     // Check if user is authorized (part of the room)
//     if (!room.userIds.includes(userId)) {
//       return res.status(404).json({
//         success: false,
//         error: "Room not found",
//       });
//     }

//     if (!room.isActive) {
//       return res.status(400).json({
//         success: false,
//         error: "Room is already closed",
//       });
//     }

//     await roomController.closeRoom(roomId);
//     res.json({
//       success: true,
//       message: "Room closed successfully. All clients have been notified.",
//     });
//   } catch (error) {
//     console.error("Failed to close room:", error);
//     res.status(500).json({
//       success: false,
//       error: error.message,
//     });
//   }
// });

/**
 * PATCH /api/v1/rooms/:roomId/language
 * Set programming language for a room
 * Requires authentication and authorization (user must be in room)
 */
router.patch("/:roomId/language", authenticateHttp, async (req, res) => {
  try {
    const { roomId } = req.params;
    const { language } = req.body;
    const userId = req.userId; // Set by authenticateHttp middleware

    if (!language) {
      return res.status(400).json({
        success: false,
        error: "Programming language is required",
      });
    }

    const room = await roomController.get(roomId);

    // Check if room exists
    if (!room) {
      return res.status(404).json({
        success: false,
        error: "Room not found",
      });
    }

    // Check if user is authorized (part of the room)
    if (!room.userIds.includes(userId)) {
      return res.status(404).json({
        success: false,
        error: "Room not found",
      });
    }

    if (!room.isActive) {
      return res.status(400).json({
        success: false,
        error: "Cannot set language for a closed room",
      });
    }

    await roomController.setProgrammingLanguage(roomId, language);
    res.json({
      success: true,
      message: `Programming language updated to ${language}. All clients have been notified.`,
    });
  } catch (error) {
    console.error("Failed to set programming language:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/v1/rooms/:roomId/chat
 * Get recent chat messages for an active room
 */
router.get("/:roomId/chat", authenticateHttp, async (req, res) => {
  try {
    const { roomId } = req.params;
    const userId = req.userId;

    const room = await roomController.get(roomId);
    if (!room || !room.userIds.includes(userId)) {
      return res.status(404).json({
        success: false,
        error: "Room not found",
      });
    }

    res.json({
      success: true,
      messages: roomManager.getChatMessages(roomId),
    });
  } catch (error) {
    console.error("Failed to get chat messages:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/v1/rooms/:roomId/chat
 * Send a chat message to all connected clients in the room
 */
router.post("/:roomId/chat", authenticateHttp, async (req, res) => {
  try {
    const { roomId } = req.params;
    const { text, senderName } = req.body;
    const userId = req.userId;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({
        success: false,
        error: "Message text is required",
      });
    }

    const room = await roomController.get(roomId);
    if (!room || !room.userIds.includes(userId)) {
      return res.status(404).json({
        success: false,
        error: "Room not found",
      });
    }

    if (!room.isActive) {
      return res.status(400).json({
        success: false,
        error: "Cannot send messages in a closed room",
      });
    }

    const message = {
      id: uuidv4(),
      senderId: userId,
      senderName: senderName || userId,
      text: text.trim().slice(0, 1000),
      timestamp: new Date().toISOString(),
    };

    roomManager.addChatMessage(roomId, message);
    res.status(201).json({
      success: true,
      message,
    });
  } catch (error) {
    console.error("Failed to send chat message:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

export default router;
