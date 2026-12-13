import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import axios, { AxiosError } from "axios";
import { toast } from "react-toastify";
import { ProgrammingLanguage } from "@/utils/enums";
import { collaborationConfig } from "@/utils/config";
import { collaborationAPI, RoomDetails, questionAPI, Question, ChatMessage } from "@/lib/api-client";

let executionTimer: NodeJS.Timeout | null = null;
const EXECUTION_TIMEOUT_MS = 60000; // 60s
const VIDEO_CALL_URL = "http://localhost:8011/v1/video/";
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface TestCaseResult {
  index: number;
  input: string;
  expected: string;
  actual: string;
  passed: boolean;
  isError?: boolean;
}

export interface ExecutionResult {
  output: string;
  isError: boolean;
  testResults?: {
    passedCount: number;
    totalCount: number;
    cases: TestCaseResult[];
  };
}

interface CollaborationState {
  // Room state
  roomDetails: RoomDetails | null;
  documentContent: string;
  isLoading: boolean;
  error: string | null;

  sourceCode: string;
  isExecuting: boolean;
  executionResult: ExecutionResult | null;

  // Question state
  questionDetails: Question | null;
  isQuestionLoading: boolean;
  questionError: string | null;

  agoraToken: string | null;
  chatMessages: ChatMessage[];

  // Actions
  fetchRoomDetails: (roomId: string) => Promise<void>;
  fetchQuestionDetails: (questionId: string) => Promise<void>;
  changeLanguage: (roomId: string, language: ProgrammingLanguage) => Promise<void>;
  updateLanguage: (language: ProgrammingLanguage) => void;
  reset: () => void;

  setSourceCode: (code: string) => void;
  submitCode: (
    stdin?: string,
    testCases?: Array<{ input: string; output: string }>,
  ) => Promise<void>;
  setExecutionResult: (result: ExecutionResult) => void;
  setIsExecuting: (isExecuting: boolean) => void;

  fetchAgoraToken: (roomId: string, userId: string) => Promise<void>;
  fetchChatMessages: (roomId: string) => Promise<void>;
  sendChatMessage: (roomId: string, text: string, senderName?: string) => Promise<void>;
  addChatMessage: (message: ChatMessage) => void;
}

const initialState = {
  roomDetails: null,
  documentContent: "",
  isLoading: false,
  error: null,

  sourceCode: "",
  isExecuting: false,
  executionResult: null,
  questionDetails: null,
  isQuestionLoading: false,
  questionError: null,

  agoraToken: null,
  chatMessages: [],
};

export const useCollaborationStore = create<CollaborationState>()(
  subscribeWithSelector((set, get) => ({
    ...initialState,

    // Fetch Agora token
    fetchAgoraToken: async (roomId: string, userId: string) => {
      for (let i = 1; i <= MAX_RETRIES; i++) {
        try {
          const response = await axios.get(VIDEO_CALL_URL + `${roomId}/${userId}`);
          set({ agoraToken: response.data.rtcToken });
          return response.data.rtcToken;
        } catch (error) {
          console.error(`Failed to fetch Agora token ${i}/${MAX_RETRIES}`, error);
          if (i == MAX_RETRIES) {
            toast.error("Failed to start video service");
            return null;
          }
        }
        await sleep(RETRY_DELAY_MS);
      }
      return null;
    },

    // Fetch room details via HTTP
    fetchRoomDetails: async (roomId: string) => {
      set({ isLoading: true, error: null });
      try {
        const response = await collaborationAPI.getRoomDetails(roomId);

        if (response.success) {
          set({
            roomDetails: response.room,
            documentContent: response.document.content || "",
            isLoading: false,
          });
        } else {
          throw new Error(response.error || "Failed to fetch room details");
        }
      } catch (error) {
        const errorMessage =
          error instanceof AxiosError
            ? error.response?.data?.error || error.message
            : "Failed to fetch room details";
        set({ isLoading: false, error: errorMessage });
        toast.error(errorMessage);
      }
    },

    // Fetch question details via HTTP
    fetchQuestionDetails: async (questionId: string) => {
      set({ isQuestionLoading: true, questionError: null });
      try {
        const question = await questionAPI.getQuestionById(questionId);
        set({
          questionDetails: question,
          isQuestionLoading: false,
        });
      } catch (error) {
        const errorMessage =
          error instanceof AxiosError
            ? error.response?.data?.error || error.message
            : "Failed to fetch question details";
        set({ isQuestionLoading: false, questionError: errorMessage });
        toast.error(errorMessage);
      }
    },

    // Update language state (called when WebSocket receives language-change-notification)
    updateLanguage: (language: ProgrammingLanguage) => {
      set((state) => ({
        roomDetails: state.roomDetails
          ? { ...state.roomDetails, programmingLanguage: language }
          : null,
      }));
    },

    // Change programming language
    changeLanguage: async (roomId: string, language: ProgrammingLanguage) => {
      try {
        const response = await collaborationAPI.changeLanguage(roomId, language);

        if (!response.success) {
          throw new Error(response.error || "Failed to change language");
        }

        set((state) => ({
          roomDetails: state.roomDetails
            ? { ...state.roomDetails, programmingLanguage: language }
            : null,
        }));
      } catch (error) {
        const errorMessage =
          error instanceof AxiosError
            ? error.response?.data?.error || error.message
            : "Failed to change language";
        toast.error(errorMessage);
      }
    },

    setSourceCode: (code: string) => {
      set({ sourceCode: code });
    },

    setExecutionResult: (result) => {
      // end timer
      if (executionTimer) {
        clearTimeout(executionTimer);
        executionTimer = null;
      }
      // set result
      set({ executionResult: result, isExecuting: false });
    },

    submitCode: async (
      stdin?: string,
      testCases?: Array<{ input: string; output: string }>,
    ) => {
      const { roomDetails, sourceCode } = get();
      if (!roomDetails) {
        console.error("Missing roomDetails");
        return;
      }
      if (!sourceCode || !sourceCode.trim()) {
        toast.warn("Please write some code in the Editor first!");
        return;
      }

      set({ isExecuting: true, executionResult: null });

      // clear old timers if exists
      if (executionTimer) {
        clearTimeout(executionTimer);
      }

      executionTimer = setTimeout(() => {
        set({
          isExecuting: false,
          executionResult: {
            isError: true,
            output:
              "Execution timed out. The server may be busy or the callback failed. Please try again.",
          },
        });
      }, EXECUTION_TIMEOUT_MS);

      // call POST api
      try {
        const response = await axios.post(
          `${collaborationConfig.HTTP_URL}/api/v1/code/submit-code`,
          {
            room_id: roomDetails.roomId,
            language: roomDetails.programmingLanguage,
            source_code: sourceCode,
            stdin: stdin || "",
            ...(testCases && testCases.length > 0 ? { testCases } : {}),
          },
        );

        if (response.status !== 202) {
          throw new Error(response.data.error || "Failed to submit code");
        }
      } catch (error) {
        const errorMessage =
          error instanceof AxiosError
            ? error.response?.data?.error || error.message
            : "Failed to submit code";

        if (executionTimer) {
          clearTimeout(executionTimer);
          executionTimer = null;
        }

        set({
          isExecuting: false,
          executionResult: { output: errorMessage, isError: true },
        });
        toast.error(errorMessage);
      }
    },

    setIsExecuting(isExecuting: boolean) {
      set({ isExecuting: isExecuting });
    },

    fetchChatMessages: async (roomId: string) => {
      try {
        const res = await collaborationAPI.getChatMessages(roomId);
        if (res.success) {
          set({ chatMessages: res.messages || [] });
        }
      } catch (error) {
        console.error("Failed to fetch chat messages:", error);
      }
    },

    sendChatMessage: async (roomId: string, text: string, senderName?: string) => {
      try {
        const res = await collaborationAPI.sendChatMessage(roomId, text, senderName);
        if (res.success && res.message) {
          get().addChatMessage(res.message);
        }
      } catch (error) {
        const errorMessage =
          error instanceof AxiosError
            ? error.response?.data?.error || error.message
            : "Failed to send message";
        toast.error(errorMessage);
      }
    },

    addChatMessage: (message: ChatMessage) => {
      set((state) => {
        if (state.chatMessages.some((m) => m.id === message.id)) {
          return state;
        }
        return { chatMessages: [...state.chatMessages, message] };
      });
    },

    // Reset state
    reset: () => {
      set({
        ...initialState,
      });
    },
  })),
);

export const useCollaborationState = () => {
  const roomDetails = useCollaborationStore((state) => state.roomDetails);
  const documentContent = useCollaborationStore((state) => state.documentContent);
  const isLoading = useCollaborationStore((state) => state.isLoading);
  const error = useCollaborationStore((state) => state.error);

  const sourceCode = useCollaborationStore((state) => state.sourceCode);
  const isExecuting = useCollaborationStore((state) => state.isExecuting);
  const executionResult = useCollaborationStore((state) => state.executionResult);
  const questionDetails = useCollaborationStore((state) => state.questionDetails);
  const isQuestionLoading = useCollaborationStore((state) => state.isQuestionLoading);
  const questionError = useCollaborationStore((state) => state.questionError);
  const chatMessages = useCollaborationStore((state) => state.chatMessages);

  return {
    roomDetails,
    documentContent,
    isLoading,
    error,
    sourceCode,
    isExecuting,
    executionResult,
    questionDetails,
    isQuestionLoading,
    questionError,
    chatMessages,
  };
};

export const useCollaborationActions = () => {
  const fetchRoomDetails = useCollaborationStore((state) => state.fetchRoomDetails);
  const fetchQuestionDetails = useCollaborationStore((state) => state.fetchQuestionDetails);
  const changeLanguage = useCollaborationStore((state) => state.changeLanguage);
  const updateLanguage = useCollaborationStore((state) => state.updateLanguage);
  const reset = useCollaborationStore((state) => state.reset);

  const fetchAgoraToken = useCollaborationStore((state) => state.fetchAgoraToken);

  const setSourceCode = useCollaborationStore((state) => state.setSourceCode);
  const submitCode = useCollaborationStore((state) => state.submitCode);
  const setExecutionResult = useCollaborationStore((state) => state.setExecutionResult);
  const setIsExecuting = useCollaborationStore((state) => state.setIsExecuting);
  const fetchChatMessages = useCollaborationStore((state) => state.fetchChatMessages);
  const sendChatMessage = useCollaborationStore((state) => state.sendChatMessage);
  const addChatMessage = useCollaborationStore((state) => state.addChatMessage);

  return {
    fetchRoomDetails,
    fetchQuestionDetails,
    fetchAgoraToken,
    changeLanguage,
    updateLanguage,
    reset,
    setSourceCode,
    submitCode,
    setExecutionResult,
    setIsExecuting,
    fetchChatMessages,
    sendChatMessage,
    addChatMessage,
  };
};
