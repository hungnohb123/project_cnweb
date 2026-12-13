import * as React from "react";
import { Separator } from "@/components/ui/separator";
import { Card, CardTitle, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, FlaskConical, Play, Terminal, XCircle } from "lucide-react";
import { useCollaborationState, useCollaborationActions } from "@/stores/collaboration-store";
import { Spinner } from "../ui/spinner";

export default function CodeOutputPanel() {
  const { isExecuting, executionResult, questionDetails } = useCollaborationState();
  const { submitCode } = useCollaborationActions();

  const [stdin, setStdin] = React.useState("");
  const [showStdin, setShowStdin] = React.useState(false);

  const examples = questionDetails?.examples || [];

  const handleExecute = () => {
    submitCode(stdin);
  };

  const handleRunTests = () => {
    if (examples.length === 0) return;
    submitCode(
      "",
      examples.map((ex) => ({
        input: ex.input || "",
        output: ex.output || "",
      })),
    );
  };

  return (
    <Card className={"rounded-none min-h-full h-auto w-full flex flex-col"}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 p-3 sticky top-0 z-10 bg-white">
        <CardTitle className="text-base">Output</CardTitle>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant={showStdin ? "secondary" : "outline"}
            onClick={() => setShowStdin((prev) => !prev)}
          >
            <Terminal className="h-4 w-4 mr-1" />
            Input
          </Button>
          {examples.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleRunTests}
              disabled={isExecuting}
            >
              <FlaskConical className="h-4 w-4 mr-1" />
              Run Tests ({examples.length})
            </Button>
          )}
          <Button size="sm" variant="default" onClick={handleExecute} disabled={isExecuting}>
            {isExecuting ? <Spinner className="h-4 w-4 mr-1" /> : <Play className="h-4 w-4 mr-1" />}
            {isExecuting ? "Executing..." : "Execute"}
          </Button>
        </div>
      </CardHeader>
      <Separator />

      {showStdin && (
        <div className="p-3 border-b bg-gray-50">
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Custom Input (stdin)
          </label>
          <Textarea
            value={stdin}
            onChange={(e) => setStdin(e.target.value)}
            placeholder="Enter standard input for your program..."
            rows={3}
            className="font-mono text-xs bg-white"
          />
        </div>
      )}

      <CardContent className="min-h-full h-auto w-full p-4 space-y-3">
        {executionResult?.testResults ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Badge
                variant={executionResult.isError ? "destructive" : "default"}
                className={!executionResult.isError ? "bg-green-600" : ""}
              >
                {executionResult.testResults.passedCount}/{executionResult.testResults.totalCount}{" "}
                Passed
              </Badge>
              <span className="text-sm text-gray-600">{executionResult.output}</span>
            </div>
            <div className="space-y-2">
              {executionResult.testResults.cases.map((tc) => (
                <div
                  key={tc.index}
                  className={`p-2.5 rounded-md border text-xs font-mono ${
                    tc.passed ? "bg-green-50 border-green-200" : "bg-red-50 border-red-200"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold mb-1">
                    {tc.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-green-600" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-600" />
                    )}
                    <span>Case {tc.index}</span>
                  </div>
                  <div className="text-gray-700">Input: {tc.input || "(empty)"}</div>
                  <div className="text-gray-700">Expected: {tc.expected}</div>
                  <div className={tc.passed ? "text-green-700" : "text-red-700"}>
                    Actual: {tc.actual || "(empty)"}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <pre
            style={{
              color: executionResult
                ? executionResult?.isError
                  ? "var(--destructive)"
                  : "#22c55e"
                : "inherit",
              whiteSpace: "pre-wrap",
              fontFamily: "var(--font-geist-mono)",
            }}
          >
            {executionResult ? executionResult.output : "Click 'Execute' to run your code."}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}
