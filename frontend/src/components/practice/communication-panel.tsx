"use client";

import { useEffect, useRef, useState } from "react";
import { Separator } from "@/components/ui/separator";
import { Card, CardTitle, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MessageSquare, Mic, MicOff, Send, Video, VideoOff } from "lucide-react";
import AgoraRTC, {
  AgoraRTCProvider,
  LocalVideoTrack,
  RemoteUser,
  useJoin,
  useLocalCameraTrack,
  useLocalMicrophoneTrack,
  usePublish,
  useRemoteUsers,
} from "agora-rtc-react";
import { useCollaborationActions, useCollaborationStore } from "@/stores/collaboration-store";
import { useAuthContext } from "@/contexts/auth-context";

const client = AgoraRTC.createClient({ codec: "vp8", mode: "rtc" });
const AGORA_APP_ID = "997489f851fa4186a4b9c65bab955777";

function AgoraVideoCall(props: { userId: string | undefined }) {
  const { userId } = props;

  const { roomDetails, agoraToken } = useCollaborationStore();

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  // mic, cam
  const { localMicrophoneTrack } = useLocalMicrophoneTrack();
  const { localCameraTrack } = useLocalCameraTrack();

  const remoteUsers = useRemoteUsers();
  console.log(">>> Agora connection: ", remoteUsers.length);

  usePublish([localMicrophoneTrack, localCameraTrack]);

  useJoin(
    {
      appid: AGORA_APP_ID,
      channel: roomDetails?.roomId || "",
      token: agoraToken,
      uid: userId,
    },
    !!agoraToken && !!userId,
  );

  useEffect(() => {
    if (localMicrophoneTrack) {
      localMicrophoneTrack.setEnabled(micOn);
    }
  }, [micOn, localMicrophoneTrack]);

  useEffect(() => {
    if (localCameraTrack) {
      localCameraTrack.setEnabled(camOn);
    }
  }, [camOn, localCameraTrack]);

  return (
    <>
      <div className="flex flex-row gap-2 flex-1 w-full">
        <div className="flex-1 bg-gray-900 rounded-md h-48 flex items-center justify-center relative overflow-hidden">
          <div className="absolute top-4 right-4 z-10 flex gap-2">
            <Button
              variant={micOn ? "default" : "destructive"}
              className="w-[50px] h-[35px]"
              onClick={() => setMicOn((prev) => !prev)}
            >
              {micOn ? <Mic /> : <MicOff />}
            </Button>
            <Button
              variant={camOn ? "default" : "destructive"}
              className="w-[50px] h-[35px]"
              onClick={() => setCamOn((prev) => !prev)}
            >
              {camOn ? <Video /> : <VideoOff />}
            </Button>
          </div>
          <span className="text-gray-400 absolute top-2 left-2 z-10 text-xs">
            {userId || "You"}
          </span>
          {camOn ? (
            <LocalVideoTrack
              track={localCameraTrack}
              play={true}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <span className="text-gray-500">Camera Off</span>
          )}
        </div>

        <div className="flex-1 bg-gray-900 rounded-md h-48 flex items-center justify-center relative overflow-hidden">
          {remoteUsers.length > 0 ? (
            remoteUsers.map((user) => (
              <div key={user.uid} className="w-full h-full">
                <span className="text-gray-400 absolute top-2 left-2 z-10 text-xs">
                  {user.uid.toString() || "Partner"}
                </span>
                {user.hasVideo ? (
                  <RemoteUser
                    user={user}
                    playAudio={true}
                    playVideo={true}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <>
                    <RemoteUser user={user} playAudio={true} playVideo={false} />
                    <div className="w-full h-full flex items-center justify-center">
                      <span className="text-gray-500">Camera Off</span>
                    </div>
                  </>
                )}
              </div>
            ))
          ) : (
            <span className="text-gray-500">Waiting...</span>
          )}
        </div>
      </div>
    </>
  );
}

export default function CommunicationPanel() {
  const { roomDetails, agoraToken, chatMessages } = useCollaborationStore();
  const { fetchAgoraToken, fetchChatMessages, sendChatMessage } = useCollaborationActions();
  const { user } = useAuthContext();
  const userId = user?.username;
  const currentUserId = user?._id;

  const [activeTab, setActiveTab] = useState<"video" | "chat">("video");
  const [messageInput, setMessageInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [lastSeenCount, setLastSeenCount] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (roomDetails?.roomId && userId && !agoraToken) {
      fetchAgoraToken(roomDetails.roomId, userId);
    }
  }, [roomDetails?.roomId, userId, agoraToken, fetchAgoraToken]);

  useEffect(() => {
    if (roomDetails?.roomId) {
      fetchChatMessages(roomDetails.roomId);
    }
  }, [roomDetails?.roomId, fetchChatMessages]);

  useEffect(() => {
    if (activeTab === "chat") {
      setLastSeenCount(chatMessages.length);
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeTab, chatMessages.length]);

  const unreadCount = activeTab === "video" ? Math.max(0, chatMessages.length - lastSeenCount) : 0;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageInput.trim();
    if (!trimmed || !roomDetails?.roomId || isSending) return;
    setIsSending(true);
    setMessageInput("");
    await sendChatMessage(roomDetails.roomId, trimmed, userId || "You");
    setIsSending(false);
  };

  return (
    <Card className="rounded-none min-h-full h-auto w-full flex flex-col">
      {/* Header */}
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 py-2.5 px-3">
        <CardTitle className="text-base">Communication</CardTitle>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={activeTab === "video" ? "default" : "outline"}
            onClick={() => setActiveTab("video")}
          >
            <Video className="h-4 w-4 mr-1" />
            Video
          </Button>
          <Button
            size="sm"
            variant={activeTab === "chat" ? "default" : "outline"}
            onClick={() => setActiveTab("chat")}
            className="relative"
          >
            <MessageSquare className="h-4 w-4 mr-1" />
            Chat
            {unreadCount > 0 && (
              <span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] px-1.5 min-w-[18px] h-[18px]">
                {unreadCount}
              </span>
            )}
          </Button>
        </div>
      </CardHeader>
      <Separator />

      {/* Video Section (kept mounted when hidden to preserve Agora call) */}
      <CardContent
        className={`flex flex-row gap-4 h-full relative p-2 ${activeTab === "video" ? "flex" : "hidden"}`}
      >
        {AGORA_APP_ID && roomDetails && userId && agoraToken ? (
          <AgoraRTCProvider client={client}>
            <AgoraVideoCall userId={userId} />
          </AgoraRTCProvider>
        ) : (
          <div className="flex items-center justify-center w-full h-48">
            <span className="text-gray-500">Loading video</span>
          </div>
        )}
      </CardContent>

      {/* Chat Section */}
      {activeTab === "chat" && (
        <CardContent className="flex flex-col flex-1 justify-between p-3 h-52 min-h-[208px]">
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {chatMessages.length === 0 ? (
              <p className="text-sm text-gray-400 text-center mt-8">
                No messages yet. Say hi to your partner!
              </p>
            ) : (
              chatMessages.map((msg) => {
                const isMe = msg.senderId === currentUserId || msg.senderName === userId;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                  >
                    <span className="text-[11px] text-gray-500 mb-0.5">{msg.senderName}</span>
                    <div
                      className={`px-3 py-1.5 rounded-lg text-sm max-w-[85%] break-words ${
                        isMe ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-900"
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          <form onSubmit={handleSendMessage} className="flex gap-2 pt-2 border-t mt-2">
            <Input
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder={
                roomDetails?.isActive ? "Type a message..." : "Room is closed (read-only)"
              }
              disabled={!roomDetails?.isActive || isSending}
              className="flex-1"
            />
            <Button
              type="submit"
              size="icon"
              disabled={!roomDetails?.isActive || !messageInput.trim() || isSending}
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </CardContent>
      )}
    </Card>
  );
}
