import React, { useMemo, useState, type ComponentType } from "react";
import { Image, Text, View } from "react-native";
import { useRpc, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import * as UI from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  decisionHistory,
  decideReview,
  listReviews,
  reviewImage,
  reviewQueryKey,
  type Review,
} from "../shared/design-review";
import { comparisonDocument } from "../shared/visual-compare-document";
import { isDarkSurface } from "./connectors/ui";
import {
  Button,
  Card,
  Chip,
  Field,
  ItemTitle,
  Meta,
  Row,
  SectionTitle,
  SPACE,
  TYPE,
} from "./kit";

type Scope = Pick<PluginAgentPanelProps, "host" | "agentId" | "theme">;
const verdictLabel = (verdict: string | undefined) =>
  verdict === "approved"
    ? "Approved"
    : verdict === "changes-requested"
      ? "Changes requested"
      : "Awaiting decision";

export function ReviewBrief({
  theme,
  brief,
}: {
  theme: PluginTheme;
  brief: NonNullable<Review["pair"]["review"]>;
}) {
  return (
    <View style={{ gap: SPACE.sm }}>
      {(
        [
          ["As is", brief.asIs],
          ["To be", brief.toBe],
        ] as const
      ).map(([label, text]) => (
        <View key={label}>
          <Meta theme={theme}>{label}</Meta>
          <Text
            selectable
            style={{ ...TYPE.body, color: theme.colors.foreground }}
          >
            {text}
          </Text>
        </View>
      ))}
      <ItemTitle theme={theme}>Evidence</ItemTitle>
      {brief.evidence.map((text, i) => (
        <Text
          key={i}
          selectable
          style={{ ...TYPE.body, color: theme.colors.foreground }}
        >
          • {text}
        </Text>
      ))}
    </View>
  );
}

function SavedComparison({
  agentId,
  host,
  theme,
  review,
}: Scope & { review: Review }) {
  const read = useRpc(reviewImage);
  const images = useQuery({
    queryKey: [...reviewQueryKey(host.id, agentId), review.id, "images"],
    queryFn: () =>
      Promise.all(
        (["before", "after"] as const).map((side) =>
          read({ agentId, id: review.id, side }),
        ),
      ),
    staleTime: Infinity,
    gcTime: 15000,
    retry: false,
  });
  const dark = isDarkSurface(theme.colors.surface0);
  const frame = useMemo(() => {
    if (!images.data) return null;
    return comparisonDocument({
      title: review.pair.title,
      before: images.data[0].uri,
      after: images.data[1].uri,
      dark,
    });
  }, [images.data, dark, review.pair.title]);
  const [frameFailed, setFrameFailed] = useState(false);
  const Frame = (
    UI as unknown as {
      HtmlFrame?: ComponentType<{
        html: string;
        height: number;
        autoHeight: { min: number; max: number };
        onError(e: { type: string }): void;
      }>;
    }
  ).HtmlFrame;
  if (images.isError)
    return (
      <Button
        theme={theme}
        label="Retry saved captures"
        onPress={() => void images.refetch()}
      />
    );
  if (!images.data || !frame)
    return <Meta theme={theme}>Loading saved captures…</Meta>;
  if (Frame && !frameFailed)
    return (
      <Frame
        html={frame}
        height={400}
        autoHeight={{ min: 180, max: 720 }}
        onError={(e) => {
          if (e.type === "load" || e.type === "script") setFrameFailed(true);
        }}
      />
    );
  return (
    <View style={{ gap: SPACE.sm }}>
      {images.data.map((image, i) => {
        const label = i === 0 ? "Before" : "After";
        return (
          <View key={label}>
            <Meta theme={theme}>{label}</Meta>
            <Image
              accessibilityLabel={label}
              source={{ uri: image.uri }}
              resizeMode="contain"
              style={{ width: "100%", height: 200 }}
            />
          </View>
        );
      })}
    </View>
  );
}

function ReviewDetail({ review, ...scope }: Scope & { review: Review }) {
  const { host, agentId, theme } = scope;
  const decide = useRpc(decideReview),
    history = useRpc(decisionHistory),
    cache = useQueryClient();
  const [draft, setDraft] = useState<{
    reason: string;
    revision: number;
  } | null>(null);
  const key = reviewQueryKey(host.id, agentId);
  const past = useQuery({
    queryKey: [...key, review.id, "history", review.revision],
    retry: false,
    enabled: review.revision > 0,
    queryFn: () => history({ agentId, id: review.id }),
  });
  const record = useMutation({
    mutationFn: (verdict: "approved" | "changes-requested") =>
      decide({
        agentId,
        id: review.id,
        revision: draft!.revision,
        decision: { verdict, reason: draft!.reason.trim() },
      }),
    onSuccess: async () => {
      setDraft(null);
      await cache.invalidateQueries({ queryKey: key });
    },
    onError: () => {
      void cache.invalidateQueries({ queryKey: key });
    },
  });
  const stale = draft !== null && draft.revision !== review.revision;
  const disabled = !draft?.reason.trim() || record.isPending || stale;
  return (
    <View style={{ gap: SPACE.md }}>
      <SavedComparison {...scope} review={review} />
      {review.pair.review && (
        <ReviewBrief theme={theme} brief={review.pair.review} />
      )}
      <Field
        theme={theme}
        fullWidth
        multiline
        label="Decision rationale"
        placeholder="What supports your decision?"
        value={draft?.reason ?? ""}
        maxLength={1200}
        onChangeText={(reason) =>
          setDraft({ reason, revision: draft?.revision ?? review.revision })
        }
      />
      <Row>
        <Button
          theme={theme}
          label="Approve design"
          primary
          disabled={disabled}
          onPress={() => record.mutate("approved")}
        />
        <Button
          theme={theme}
          label="Request changes"
          disabled={disabled}
          onPress={() => record.mutate("changes-requested")}
        />
      </Row>
      {record.error && <Meta theme={theme}>{record.error.message}</Meta>}
      {stale && (
        <Button
          theme={theme}
          label="Use latest decision and keep my draft"
          onPress={() => {
            setDraft({ ...draft!, revision: review.revision });
            record.reset();
          }}
        />
      )}
      {review.revision > 0 && (
        <ItemTitle theme={theme}>Decision history</ItemTitle>
      )}
      {past.isError && (
        <Button
          theme={theme}
          label="Retry decision history"
          onPress={() => void past.refetch()}
        />
      )}
      {past.data?.map((d) => (
        <View key={d.revision}>
          <Meta theme={theme}>
            {verdictLabel(d.verdict)} · {new Date(d.at).toLocaleString()}
          </Meta>
          <Text
            selectable
            style={{ ...TYPE.body, color: theme.colors.foreground }}
          >
            {d.reason}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function DesignReviews(scope: Scope) {
  const { agentId, theme, host } = scope;
  const read = useRpc(listReviews);
  const [offset, page] = useState(0),
    [selected, select] = useState<string | null>(null);
  const list = useQuery({
    queryKey: [...reviewQueryKey(host.id, agentId), "list", offset],
    queryFn: () => read({ agentId, offset }),
    retry: false,
  });
  if (list.isPending) return <Meta theme={theme}>Opening saved reviews…</Meta>;
  if (list.isError)
    return (
      <Row>
        <Meta theme={theme}>Saved reviews are unavailable.</Meta>
        <Button
          theme={theme}
          label="Retry reviews"
          onPress={() => void list.refetch()}
        />
      </Row>
    );
  if (!list.data.items.length && !offset)
    return (
      <Meta theme={theme}>
        Use “Save review to Chat page” on a comparison to keep its captures and
        record a decision here.
      </Meta>
    );
  return (
    <View style={{ gap: SPACE.md }}>
      <SectionTitle theme={theme} icon="ClipboardCheck">
        Design reviews
      </SectionTitle>
      {list.data.items.map((r) => (
        <Card
          key={r.id}
          theme={theme}
          title={r.pair.title}
          subtitle={new Date(r.savedAt).toLocaleString()}
        >
          <Row>
            <Chip
              theme={theme}
              label={verdictLabel(r.decision?.verdict)}
              tone={r.decision?.verdict === "approved" ? "success" : "neutral"}
            />
            <Button
              theme={theme}
              label={selected === r.id ? "Close review" : "Open review"}
              onPress={() => select(selected === r.id ? null : r.id)}
            />
          </Row>
          {r.decision && <Meta theme={theme}>{r.decision.reason}</Meta>}
          {selected === r.id && <ReviewDetail {...scope} review={r} />}
        </Card>
      ))}
      {(offset > 0 || list.data.hasMore) && (
        <Row>
          <Button
            theme={theme}
            label="Previous reviews"
            disabled={offset === 0}
            onPress={() => {
              select(null);
              page(Math.max(0, offset - 12));
            }}
          />
          <Button
            theme={theme}
            label="Next reviews"
            disabled={!list.data.hasMore}
            onPress={() => {
              select(null);
              page(offset + 12);
            }}
          />
        </Row>
      )}
    </View>
  );
}
