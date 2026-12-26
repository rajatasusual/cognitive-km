import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { initialEpistemicState, linesToList, OBJECT_TYPES, TYPE_HINTS, TYPE_LABELS, type ObjectType } from "@/lib/km";
import { createObject } from "@/lib/km-data";

export function AddKnowledge({
  defaultType = "observation",
  triggerLabel = "Add knowledge",
}: {
  defaultType?: ObjectType;
  triggerLabel?: string;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ObjectType>(defaultType);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [context, setContext] = useState("");
  const [mechanism, setMechanism] = useState("");
  const [assumptions, setAssumptions] = useState("");
  const [falsifiers, setFalsifiers] = useState("");

  const save = useMutation({
    mutationFn: () =>
      createObject({
        type,
        title: title.trim(),
        content: content.trim(),
        context: context.trim(),
        origin: "human",
        epistemic_status: initialEpistemicState(type),
        details:
          type === "hypothesis"
            ? {
                mechanism: mechanism.trim(),
                assumptions: linesToList(assumptions),
                falsifiers: linesToList(falsifiers),
              }
            : {},
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["objects"] });
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      toast.success(`${TYPE_LABELS[type]} saved`);
      setOpen(false);
      setTitle("");
      setContent("");
      setContext("");
      setMechanism("");
      setAssumptions("");
      setFalsifiers("");
    },
    onError: () => toast.error("That could not be saved. Please try again."),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>{triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add to your knowledge</DialogTitle>
          <DialogDescription>{TYPE_HINTS[type]}.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) save.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="ak-type">Kind</Label>
            <Select value={type} onValueChange={(v) => setType(v as ObjectType)}>
              <SelectTrigger id="ak-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OBJECT_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ak-title">{type === "hypothesis" ? "Proposition" : "Title"}</Label>
            <Input id="ak-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ak-content">Details</Label>
            <Textarea id="ak-content" value={content} onChange={(e) => setContent(e.target.value)} rows={4} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ak-context">Context and scope</Label>
            <Input
              id="ak-context"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Who, when, under what conditions"
            />
          </div>
          {type === "hypothesis" ? (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="ak-mechanism">Proposed mechanism</Label>
                <Textarea id="ak-mechanism" value={mechanism} onChange={(e) => setMechanism(e.target.value)} rows={2} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ak-assumptions">Assumptions (one per line)</Label>
                <Textarea id="ak-assumptions" value={assumptions} onChange={(e) => setAssumptions(e.target.value)} rows={2} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ak-falsifiers">What would prove it wrong (one per line)</Label>
                <Textarea id="ak-falsifiers" value={falsifiers} onChange={(e) => setFalsifiers(e.target.value)} rows={2} />
              </div>
            </>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={save.isPending || !title.trim()}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
