"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { agentConfigSchema, type AgentConfigFormValues } from "@/lib/validators";
import { DEFAULT_AGENT_VALUES, LLM_MODELS, PLAY_STYLES } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Bot, Brain, Flame, Eye, Sparkles } from "lucide-react";

interface AgentFormProps {
  defaultValues?: Partial<AgentConfigFormValues>;
  onSubmit: (values: AgentConfigFormValues) => void;
  isLoading?: boolean;
  submitLabel?: string;
}

export function AgentForm({
  defaultValues,
  onSubmit,
  isLoading = false,
  submitLabel = "Save Agent",
}: AgentFormProps) {
  const form = useForm<AgentConfigFormValues>({
    resolver: zodResolver(agentConfigSchema),
    defaultValues: { ...DEFAULT_AGENT_VALUES, ...defaultValues },
  });

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        {/* ---- Identity ---- */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              Identity
            </CardTitle>
            <CardDescription>
              Name your agent and give it a personality.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Agent Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. The Shark" {...field} />
                  </FormControl>
                  <FormDescription>
                    A memorable name for your AI poker agent.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="personalityPrompt"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Personality Prompt</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="e.g. You are a seasoned Vegas card shark who speaks in short, confident phrases and never shows weakness..."
                      className="min-h-[100px] resize-y"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Optional prompt to shape the agent&apos;s personality and communication style.
                    ({field.value?.length ?? 0}/500)
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        {/* ---- Strategy ---- */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              Strategy
            </CardTitle>
            <CardDescription>
              Configure how your agent approaches the game.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            {/* Play Style */}
            <FormField
              control={form.control}
              name="playStyle"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Play Style</FormLabel>
                  <FormControl>
                    <RadioGroup
                      value={field.value}
                      onValueChange={field.onChange}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                    >
                      {PLAY_STYLES.map((style) => (
                        <Label
                          key={style.value}
                          htmlFor={style.value}
                          className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors hover:bg-accent ${
                            field.value === style.value
                              ? "border-primary bg-primary/5"
                              : "border-border"
                          }`}
                        >
                          <RadioGroupItem
                            value={style.value}
                            id={style.value}
                            className="mt-0.5"
                          />
                          <div>
                            <div className="font-medium text-sm">{style.label}</div>
                            <div className="text-xs text-muted-foreground mt-1">
                              {style.description}
                            </div>
                          </div>
                        </Label>
                      ))}
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Risk Tolerance */}
            <FormField
              control={form.control}
              name="riskTolerance"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel className="flex items-center gap-2">
                      <Flame className="h-4 w-4 text-orange-500" />
                      Risk Tolerance
                    </FormLabel>
                    <span className="text-sm font-mono text-muted-foreground">
                      {field.value}%
                    </span>
                  </div>
                  <FormControl>
                    <Slider
                      value={[field.value]}
                      onValueChange={(v) => field.onChange(v[0])}
                      min={0}
                      max={100}
                      step={1}
                      className="py-2"
                    />
                  </FormControl>
                  <FormDescription>
                    How willing the agent is to take risks. Low = conservative, High = aggressive.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Deception / Bluff Frequency */}
            <FormField
              control={form.control}
              name="deception"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-purple-500" />
                      Deception (Bluff Frequency)
                    </FormLabel>
                    <span className="text-sm font-mono text-muted-foreground">
                      {field.value}%
                    </span>
                  </div>
                  <FormControl>
                    <Slider
                      value={[field.value]}
                      onValueChange={(v) => field.onChange(v[0])}
                      min={0}
                      max={100}
                      step={1}
                      className="py-2"
                    />
                  </FormControl>
                  <FormDescription>
                    How often the agent will attempt to bluff. Low = honest, High = deceptive.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Opponent Model Depth */}
            <FormField
              control={form.control}
              name="opponentModelDepth"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel className="flex items-center gap-2">
                      <Eye className="h-4 w-4 text-blue-500" />
                      Opponent Modeling Depth
                    </FormLabel>
                    <span className="text-sm font-mono text-muted-foreground">
                      Level {field.value}
                    </span>
                  </div>
                  <FormControl>
                    <Slider
                      value={[field.value]}
                      onValueChange={(v) => field.onChange(v[0])}
                      min={1}
                      max={5}
                      step={1}
                      className="py-2"
                    />
                  </FormControl>
                  <FormDescription>
                    How deeply the agent analyzes opponents&apos; moves. Higher = more
                    compute, better reads.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        {/* ---- Model ---- */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              Base Model
            </CardTitle>
            <CardDescription>
              Choose the LLM that powers your agent&apos;s decision-making.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FormField
              control={form.control}
              name="baseLLM"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>LLM Model</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select a model" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {LLM_MODELS.map((model) => (
                        <SelectItem key={model.value} value={model.value}>
                          <div className="flex flex-col">
                            <span>{model.label}</span>
                            <span className="text-xs text-muted-foreground">
                              {model.description}
                            </span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        {/* Submit */}
        <div className="flex justify-end gap-3">
          <Button type="submit" size="lg" disabled={isLoading}>
            {isLoading ? "Saving..." : submitLabel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
