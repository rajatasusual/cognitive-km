import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Combobox } from "@/components/combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { label, RELATIONSHIP_TYPES } from "@/lib/km";
import { createRelationship } from "@/lib/km-data";

/** Lets a person record a connection from one item to another, with the reason for it. */
export function AddConnection({ object, others }: { object: { id: string; title: string }; others: { id: string; title: string }[] }) {
  const queryClient = useQueryClient();
  const [type, setType] = useState<string>("supports");
  const [target, setTarget] = useState("");
  const [why, setWhy] = useState("");
  const add = useMutation({
    mutationFn: () =>
      createRelationship(
        { source_object_id: object.id, target_object_id: target, type, origin: "human", status: "assessed", rationale: why.trim() },
        object.title,
      ),
    onSuccess: async () => {
      setTarget("");
      setWhy("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]);
      toast.success("Connection added");
    },
    onError: () => toast.error("That change could not be saved."),
  });
  return (
    <form
      className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]"
      onSubmit={(e) => {
        e.preventDefault();
        if (target) add.mutate();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="rel-type">This item…</Label>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger id="rel-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RELATIONSHIP_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {label(t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor="rel-target">…this other item</Label>
        <Combobox
          id="rel-target"
          value={target}
          onChange={setTarget}
          options={others.map((o) => ({ value: o.id, label: o.title }))}
          placeholder="Choose an item"
          searchPlaceholder="Type part of the item's title"
          emptyText="No item matches."
        />
      </div>
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="rel-why">Why, and under what conditions</Label>
        <Input id="rel-why" value={why} onChange={(e) => setWhy(e.target.value)} />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" variant="outline" disabled={!target || add.isPending}>
          {add.isPending ? "Adding…" : "Add connection"}
        </Button>
      </div>
    </form>
  );
}
