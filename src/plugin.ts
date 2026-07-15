import streamDeck from "@elgato/streamdeck";
import { UsageAction } from "./actions/usage-action";

streamDeck.actions.registerAction(new UsageAction());
streamDeck.connect();
