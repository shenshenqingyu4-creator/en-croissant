import { Alert, Button, Input, NumberInput, Text, TextInput } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import { open } from "@tauri-apps/plugin-dialog";
import { resolve } from "@tauri-apps/api/path";
import { writeFile } from "@tauri-apps/plugin-fs";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { match } from "ts-pattern";
import { commands, type UciOptionConfig } from "@/bindings";
import { getEnginesDir } from "@/utils/directories";
import { type LocalEngine, requiredEngineSettings } from "@/utils/engines";
import { usePlatform } from "@/utils/files";
import { unwrap } from "@/utils/unwrap";
import FileInput from "../common/FileInput";

export default function EngineForm({
  onSubmit,
  form,
  submitLabel,
}: {
  onSubmit: (values: LocalEngine) => void;
  form: UseFormReturnType<LocalEngine>;
  submitLabel: string;
}) {
  const { t } = useTranslation();

  const { os } = usePlatform();
  const config = useRef<{ name: string; options: UciOptionConfig[] } | null>(null);
  const androidFileInput = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const settings = config.current?.options
    .filter((o) => requiredEngineSettings.includes(o.value.name))
    .filter((o) => o.type !== "button")
    .map((o) => ({
      name: o.value.name,
      value: o.value.default as string | number | boolean,
    }));

  const filters = match(os)
    .with("windows", () => [{ name: "Executable Files", extensions: ["exe"] }])
    .otherwise(() => []);

  const inspectEngine = async (path: string) => {
    await commands.setFileAsExecutable(path);
    config.current = unwrap(await commands.getEngineConfig(path));
    form.setFieldValue("path", path);
    form.setFieldValue("name", config.current.name);
    setImportError(null);
  };

  const importAndroidEngine = async (file: File) => {
    // Android's document picker returns a content:// URI. It is not a POSIX
    // executable path, so copy the selected bytes into app-private storage first.
    const enginesDir = await getEnginesDir();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_") || "engine";
    const destination = await resolve(enginesDir, `${crypto.randomUUID()}-${safeName}`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    await writeFile(destination, bytes);
    await inspectEngine(destination);
  };

  return (
    <form
      onSubmit={form.onSubmit(async (values) =>
        onSubmit({ ...values, loaded: true, settings: settings || [] }),
      )}
    >
      {os === "android" && (
        <input
          ref={androidFileInput}
          type="file"
          accept="*/*"
          hidden
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            try {
              await importAndroidEngine(file);
            } catch (error) {
              setImportError(error instanceof Error ? error.message : String(error));
            }
          }}
        />
      )}
      <FileInput
        label={t("Engines.Add.BinaryFile")}
        description={t("Engines.Add.BinaryFile.Desc")}
        filename={form.values.path}
        withAsterisk
        onClick={async () => {
          try {
            if (os === "android") {
              androidFileInput.current?.click();
              return;
            }
            const selected = await open({
              multiple: false,
              filters,
            });
            if (!selected) return;
            await inspectEngine(selected as string);
          } catch (error) {
            setImportError(error instanceof Error ? error.message : String(error));
          }
        }}
      />
      {importError && (
        <Alert color="red" title={t("Common.Error")} mt="xs">
          {importError}
        </Alert>
      )}

      <TextInput
        label={t("Engines.Add.Name")}
        placeholder={t("Engines.Add.Name.Autodetect")}
        withAsterisk
        {...form.getInputProps("name")}
      />

      <NumberInput
        label="Elo"
        placeholder={t("Engines.Add.Elo.Desc")}
        {...form.getInputProps("elo")}
      />

      <Input.Wrapper
        label={t("Engines.Add.ImageFile")}
        description={t("Engines.Add.ImageFile.Desc")}
        {...form.getInputProps("image")}
      >
        <Input
          component="button"
          type="button"
          onClick={async () => {
            const selected = await open({
              multiple: false,
              filters: [
                {
                  name: "Image",
                  extensions: ["png", "jpeg"],
                },
              ],
            });
            form.setFieldValue("image", selected as string);
          }}
        >
          <Text lineClamp={1}>{form.values.image}</Text>
        </Input>
      </Input.Wrapper>

      <Button fullWidth mt="xl" type="submit">
        {submitLabel}
      </Button>
    </form>
  );
}
