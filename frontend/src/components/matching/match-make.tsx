"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { Difficulty } from "@/utils/enums";
import { useMatchingState, useMatchingActions } from "@/stores/matching-store";
import { clsx } from "clsx";
import { LeafIcon, FlameIcon, LightningIcon } from "./difficulty-icons";
import { topics } from "./topic-icons";
import { accountAPI, collaborationAPI } from "@/lib/api-client";
import { toast } from "react-toastify";
import { Link2, Users } from "lucide-react";

const MatchMake = () => {
  const router = useRouter();
  const { isMatching, isRoomPreparing, selectedTopic, matchFound } = useMatchingState();
  const { startMatch, setSelectedTopic } = useMatchingActions();
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty | null>(null);
  const [joinInput, setJoinInput] = useState("");
  const [isCreatingPrivate, setIsCreatingPrivate] = useState(false);
  const [isJoiningPrivate, setIsJoiningPrivate] = useState(false);

  const chunkTopics = (topicList: typeof topics, size: number) => {
    const chunks = [];
    for (let i = 0; i < topicList.length; i += size) {
      chunks.push(topicList.slice(i, i + size));
    }
    return chunks;
  };

  const topicChunks = chunkTopics(topics, 8);

  const findMatch = async () => {
    try {
      const authUser = await accountAPI.getAccount();
      if (authUser) {
        const difficulty = selectedDifficulty || "all";
        const topic = selectedTopic || "all";
        startMatch(difficulty, topic);
      }
    } catch (err) {
      console.error("User expired before matchmaking:", err);
    }
  };

  const handleCreatePrivateRoom = async () => {
    if (isCreatingPrivate) return;
    setIsCreatingPrivate(true);
    try {
      const difficulty = selectedDifficulty
        ? selectedDifficulty.charAt(0) + selectedDifficulty.slice(1).toLowerCase()
        : "all";
      const topic = selectedTopic || "all";
      const res = await collaborationAPI.createPrivateRoom(topic, difficulty);
      if (res.success && res.room?.roomId) {
        const inviteUrl = `${window.location.origin}/practice/${res.room.roomId}?invite=1`;
        await navigator.clipboard?.writeText(inviteUrl).catch(() => {});
        toast.success("Private room created! Invite link copied to clipboard.");
        router.push(`/practice/${res.room.roomId}`);
      }
    } catch (err) {
      console.error("Failed to create private room:", err);
      toast.error("Failed to create private room");
    } finally {
      setIsCreatingPrivate(false);
    }
  };

  const handleJoinPrivateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw || isJoiningPrivate) return;

    // Extract roomId whether user pasted a full invite URL or just the roomId
    const match = raw.match(/\/practice\/([^/?#]+)/);
    const targetRoomId = match ? match[1] : raw;

    setIsJoiningPrivate(true);
    try {
      const res = await collaborationAPI.joinRoom(targetRoomId);
      if (res.success) {
        toast.success("Joined private room!");
        router.push(`/practice/${targetRoomId}`);
      }
    } catch (err) {
      console.error("Failed to join private room:", err);
      toast.error("Could not join room. Check the Room ID or invite link.");
    } finally {
      setIsJoiningPrivate(false);
    }
  };

  if (isMatching || isRoomPreparing || (!isMatching && matchFound)) {
    const displayMessage = isRoomPreparing
      ? "Preparing your room..."
      : "Finding your practice partner...";
    const displaySubmessage = isRoomPreparing
      ? "Match found! Setting up your collaboration space..."
      : "Please wait while we search for a match. You can navigate to other pages while waiting.";

    return (
      <div className="max-w-4xl mx-auto px-6 pt-24">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-[#20222E] mb-4">{displayMessage}</h1>
          <p className="text-lg text-gray-600 mb-6">{displaySubmessage}</p>
          {!isRoomPreparing && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 max-w-md mx-auto">
              <p className="text-sm text-blue-800">
                💡 The timer will stay visible on all pages until a match is found or you cancel the
                search.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-6">
      <div className="text-center mb-8">
        <h1 className="text-4xl font-bold text-[#20222E] mb-2">Find your practice partner</h1>
        <p className="text-lg text-gray-600">
          Connect with peers to practice technical interviews together
        </p>
        <p className="text-sm text-gray-500 mt-2">
          Choose difficulty level, topic, or both (leave blank for &quot;all&quot;)
        </p>
      </div>

      <Card className="bg-white p-8 rounded-2xl shadow-lg">
        <div className="mb-8">
          <h2 className="text-xl font-semibold text-[#20222E] mb-2">Select difficulty level</h2>
          <p className="text-sm text-gray-600 mb-4">
            Choose a difficulty level, or skip to match with any difficulty
          </p>
          <div className="flex gap-4 justify-between">
            {Object.values(Difficulty).map((difficulty) => {
              const isSelected = selectedDifficulty === difficulty;
              const getIcon = () => {
                switch (difficulty) {
                  case Difficulty.EASY:
                    return (
                      <>
                        <LeafIcon />
                      </>
                    );
                  case Difficulty.MEDIUM:
                    return <FlameIcon />;
                  case Difficulty.HARD:
                    return <LightningIcon />;
                  default:
                    return null;
                }
              };

              return (
                <button
                  key={difficulty}
                  onClick={() => setSelectedDifficulty(isSelected ? null : difficulty)}
                  disabled={isMatching}
                  className={clsx(
                    "w-80 flex items-center justify-center gap-2 px-6 py-3 rounded-lg font-medium transition-all",
                    {
                      "bg-[#4A5568] text-white": isSelected,
                      "bg-gray-100 text-gray-700 hover:bg-gray-200": !isSelected,
                      "opacity-50 cursor-not-allowed": isMatching,
                    },
                  )}
                >
                  {getIcon()}
                  {difficulty.charAt(0) + difficulty.slice(1).toLowerCase()}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mb-8">
          <h2 className="text-xl font-semibold text-[#20222E] mb-2">Choose Topic</h2>
          <p className="text-sm text-gray-600 mb-4">
            Select a specific topic, or skip to match with any topic
          </p>
          <div className="relative">
            <Carousel
              opts={{
                align: "start",
                loop: true,
              }}
              className="w-full"
            >
              <CarouselContent className="-ml-2 md:-ml-4">
                {topicChunks.map((chunk, chunkIndex) => (
                  <CarouselItem key={chunkIndex} className="pl-2 md:pl-4">
                    <div className="grid grid-cols-4 gap-3">
                      {chunk.map((topic: (typeof topics)[0]) => {
                        // const IconComponent = topic.icon;
                        const isSelected = selectedTopic === topic.name;

                        return (
                          <button
                            key={topic.id}
                            onClick={() => setSelectedTopic(isSelected ? null : topic.name)}
                            disabled={isMatching}
                            className={clsx("p-3 rounded-lg text-center transition-all", {
                              "bg-blue-50 border-2 border-blue-500": isSelected,
                              "bg-white border border-gray-200 hover:border-gray-300": !isSelected,
                              "opacity-50 cursor-not-allowed": isMatching,
                            })}
                          >
                            <div className="flex justify-center mb-2">
                              {/* <IconComponent /> */}
                            </div>
                            <p className="text-xs font-medium text-gray-700 leading-tight">
                              {topic.name}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </CarouselItem>
                ))}
              </CarouselContent>
              <CarouselPrevious className="left-0 bg-[#20222E] text-white hover:bg-gray-700 border-none" />
              <CarouselNext className="right-0 bg-[#20222E] text-white hover:bg-gray-700 border-none" />
            </Carousel>
          </div>
        </div>

        <div className="mb-6 p-4 bg-gray-50 rounded-lg">
          <h3 className="text-sm font-medium text-gray-700 mb-2">Current Selection:</h3>
          <div className="flex flex-wrap gap-2">
            <span className="px-3 py-1 bg-[#4A5568] text-white rounded-full text-sm">
              Difficulty:{" "}
              {selectedDifficulty
                ? selectedDifficulty.charAt(0) + selectedDifficulty.slice(1).toLowerCase()
                : "All"}
            </span>
            <span className="px-3 py-1 bg-blue-500 text-white rounded-full text-sm">
              Topic: {selectedTopic ? topics.find((t) => t.name === selectedTopic)?.name : "All"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            onClick={findMatch}
            disabled={isMatching}
            className={clsx("px-8 py-3 rounded-lg font-medium transition-colors", {
              "bg-[#20222E] text-white hover:bg-gray-700": !isMatching,
              "bg-gray-400 text-gray-200 cursor-not-allowed": isMatching,
            })}
          >
            {isMatching ? "Searching..." : "Find your practice partner"}
          </Button>
          <Button
            variant="outline"
            onClick={handleCreatePrivateRoom}
            disabled={isMatching || isCreatingPrivate}
            className="px-6 py-3 rounded-lg font-medium"
          >
            <Users className="h-4 w-4 mr-2" />
            {isCreatingPrivate ? "Creating..." : "Create Private Room"}
          </Button>
        </div>

        <form
          onSubmit={handleJoinPrivateRoom}
          className="mt-6 pt-5 border-t flex flex-col sm:flex-row items-center gap-2"
        >
          <div className="relative flex-1 w-full">
            <Link2 className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="Have an invite link or Room ID? Paste here to join..."
              className="pl-9"
              disabled={isMatching || isJoiningPrivate}
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            disabled={!joinInput.trim() || isMatching || isJoiningPrivate}
            className="w-full sm:w-auto"
          >
            {isJoiningPrivate ? "Joining..." : "Join Private Room"}
          </Button>
        </form>
      </Card>
    </div>
  );
};

export default MatchMake;
