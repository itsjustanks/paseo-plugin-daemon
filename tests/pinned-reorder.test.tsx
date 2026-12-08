import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
vi.mock("@getpaseo/plugin/client/react-native",()=>({Icon:()=>null}));
const native = vi.hoisted(() => ({platform:"web",handlers: {} as any}));
vi.mock("react-native",()=>({Platform:{get OS(){return native.platform;}},PanResponder:{create:(handlers:any)=>{native.handlers=handlers;return {panHandlers:{}};}},Pressable:"Pressable",View:"View",Text:"Text"}));
import { PinnedReorder, pinnedDrop, pinnedTarget, type PinnedMeasurements } from "../client/pinned-reorder";
const order=['workspace:["a","same"]','workspace:["b","same"]'];
const theme={colors:{foreground:"black",foregroundMuted:"gray"}} as any;
function drag(source=order[0],types=["application/x-superpowers-pinned"]) {
  return {dataTransfer:{types,getData:vi.fn(()=>source),setData:vi.fn(),effectAllowed:"",dropEffect:""},preventDefault:vi.fn(),stopPropagation:vi.fn()};
}
it("accepts only matching drag data, validates current refs and preserves mixed-host identity",()=>{
  const move=vi.fn(),event=drag();
  pinnedDrop(event,order[1],order,move);
  expect(move).toHaveBeenCalledWith(order[0],order[1]);
  expect(event.preventDefault).toHaveBeenCalled();
  for(const invalid of [drag("missing"),drag(order[0],["text/plain"]),drag(order[1])]) pinnedDrop(invalid,order[1],order,move);
  pinnedDrop(event,"missing",order,move);
  expect(move).toHaveBeenCalledTimes(1);
});
it("wires web drag start/drop, accessible button activation without row handlers",async()=>{
  native.platform="web";
  const move=vi.fn(); let ui!:ReactTestRenderer;
  await act(async()=>{ui=create(<PinnedReorder id={order[0]} order={order} theme={theme} disabled={false} move={move} measurements={new Map()}>row</PinnedReorder>);});
  const start=ui.root.findAllByType("div").find(node=>node.props.draggable)!;
  const event=drag();start.props.onDragStart(event);
  expect(event.dataTransfer.setData).toHaveBeenCalledWith("application/x-superpowers-pinned",order[0]);
  const button=ui.root.findByProps({accessibilityLabel:"Move pinned down: "+order[0]});
  expect(button.props.accessibilityRole).toBe("button");
  button.props.onPress();
  expect(move.mock.calls).toEqual([[order[0],order[1]]]);
  const drop=ui.root.findAllByType("div").find(node=>node.props.onDrop)!;
  drop.props.onDrop(drag(order[1]));
  expect(move).toHaveBeenLastCalledWith(order[1],order[0]);
  await act(async()=>ui.unmount());
});
it("refreshes native target bounds on handle grant and resolves release in screen coordinates",async()=>{
  native.platform="ios";
  const move=vi.fn(),measure=vi.fn(),measurements:PinnedMeasurements=new Map([[order[1],{top:150,bottom:200,measure}]]);
  let ui!:ReactTestRenderer;
  await act(async()=>{ui=create(<PinnedReorder id={order[0]} order={order} theme={theme} disabled={false} move={move} measurements={measurements}>row</PinnedReorder>);});
  expect(native.handlers.onStartShouldSetPanResponder()).toBe(true);
  native.handlers.onPanResponderGrant();expect(measure).toHaveBeenCalled();
  native.handlers.onPanResponderRelease(null,{moveY:170,dy:50});
  expect(move).toHaveBeenCalledWith(order[0],order[1]);
  native.handlers.onPanResponderRelease(null,{moveY:170,dy:3});
  expect(move).toHaveBeenCalledTimes(1);
  expect(pinnedTarget(999,measurements)).toBeUndefined();
  await act(async()=>ui.update(<PinnedReorder id={order[0]} order={order} theme={theme} disabled move={move} measurements={measurements}>row</PinnedReorder>));
  expect(native.handlers.onStartShouldSetPanResponder()).toBe(false);
  native.handlers.onPanResponderRelease(null,{moveY:170,dy:50});expect(move).toHaveBeenCalledTimes(1);
  await act(async()=>ui.unmount());
});
