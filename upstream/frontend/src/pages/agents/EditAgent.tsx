import SearchPicker from "@/components/SearchPicker";
import React, { useState, useEffect } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { Box, Flex, Heading, Text, TextField } from "@radix-ui/themes";
import { Button, Card, Textarea } from "@/components/ui";
import { ArrowLeftIcon } from "@radix-ui/react-icons";
import { getAgent, updateAgent } from "../../api/agents";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import centers from "../../../../shared/countries.json";
import { countryName, locationText } from "../../lib/location";
import CountryFlag from "@/components/CountryFlag";
import type { AgentLocation } from "../../types/agents";

const EditAgent = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);

  // 检查是否从列表页面进入
  const searchParams = new URLSearchParams(location.search);
  const fromList = searchParams.get("from") === "list";

  const handleGoBack = () => {
    if (fromList) {
      navigate("/agents");
    } else {
      navigate(`/agents/${id}`);
    }
  };
  const [formData, setFormData] = useState<{
    name: string;
    remark: string;
  }>({
    name: "",
    remark: "",
  });
  const { t, i18n } = useTranslation();
  const [manual, setManual] = useState(false);
  const [detected, setDetected] = useState<AgentLocation | null>(null);
  const [geo, setGeo] = useState({ country: "", city: "", latitude: "", longitude: "" });
  const countries = React.useMemo(() => Object.keys(centers)
    .map(code => ({
      value: code, label: countryName(code, i18n.language), detail: code, prefix: <CountryFlag code={code} />,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, i18n.language)), [i18n.language]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    getAgent(Number(id)).catch(() => null).then(response => {
      if (!active) return;
      setLoading(false);
      if (!response?.success || !response.agent) {
        setNotFound(true);
        return;
      }
      const agent = response.agent;
      setNotFound(false);
      setDetected(agent.geo_auto ?? null);
      setManual(!!agent.geo_override);
      const point = agent.geo_override ?? agent.geo_auto;
      setGeo({
        country: point?.country ?? "",
        city: point?.city ?? "",
        latitude: String(point?.latitude ?? ""),
        longitude: String(point?.longitude ?? ""),
      });
      setFormData({ name: agent.name, remark: agent.remark ?? "" });
    });
    return () => { active = false; };
  }, [id]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manual && !geo.country) {
      toast.error(t("picker.countryRequired"));
      return;
    }
    setLoading(true);

    // 准备提交数据 - 包含名称和备注
    const payload = {
      name: formData.name,
      remark: formData.remark,
      geo_override: manual ? { ...geo, latitude: Number(geo.latitude), longitude: Number(geo.longitude) } : null,
    };

    // 调用API更新客户端
    const response = await updateAgent(Number(id), payload);

    if (response.success) {
      toast.success(t("agent.form.updateSuccess"));

      handleGoBack();
    } else {
      toast.error(t("agent.form.updateError", "Failed to update agent."));
    }
    setLoading(false);
  };

  if (notFound) {
    return (
      <Box>
        <Flex justify="center" align="center">
          <Card>
            <Flex direction="column" align="center" gap="4" p="4">
              <Heading size="6">{t("agents.notFound")}</Heading>
              <Text>{t("agents.notFoundId", { id })}</Text>
              <Button onClick={() => navigate("/agents")}>
                {t("common.backToList")}
              </Button>
            </Flex>
          </Card>
        </Flex>
      </Box>
    );
  }

  return (
    <Box>
      <div className="form-page">
        <Flex justify="between" align="center">
          <Flex align="center" gap="2">
            <Button
              variant="secondary"
              onClick={handleGoBack}
            >
              <ArrowLeftIcon />
            </Button>
            <Heading size="6">
              {t("agent.form.editingClient", { name: formData.name })}
            </Heading>
          </Flex>
        </Flex>
        <Card className="mt-4">
          <form onSubmit={handleSubmit}>
            <Flex direction="column" gap="2">
              <Box mb="4">
                <Text as="label" size="2" mb="1" weight="bold">
                  {t("agent.form.name")}{" "}
                  <Text size="2" color="red">
                    *
                  </Text>
                </Text>
                <TextField.Input
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder={t("agent.form.namePlaceholder")}
                  required
                />
                <Text size="1" color="gray" mt="1">
                  {t("agent.form.nameHelp")}
                </Text>
              </Box>

              <Box mb="4">
                <Text as="label" size="2" mb="1" weight="bold">
                  {t("agent.form.remark")}
                </Text>
                <Textarea
                  name="remark"
                  value={formData.remark}
                  onChange={handleChange}
                  placeholder={t("agent.form.remarkPlaceholder")}
                />
              </Box>

              <fieldset className="grid min-w-0 gap-4 border-t pt-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-semibold">{t("geo.location")}</h2>
                  <div className="flex gap-1 rounded-xl bg-muted p-1">
                    {[false, true].map(value => (
                      <Button type="button" size="sm" key={String(value)} aria-pressed={manual === value}
                        variant={manual === value ? "default" : "ghost"} onClick={() => setManual(value)}>
                        {t(value ? "geo.custom" : "geo.auto")}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="break-all text-muted-foreground">
                  {t("geo.ip")} · {detected?.ip} {locationText(detected, i18n.language) || t("geo.unknown")}
                </div>
                {manual && (
                  <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                    <div className="grid min-w-0 gap-2">
                      {t("geo.country")}
                      <SearchPicker value={geo.country} options={countries} label={t("geo.country")}
                        onChange={country => {
                          const [lat, lng] = centers[country as keyof typeof centers];
                          setGeo({ country, city: "", latitude: String(lat), longitude: String(lng) });
                        }} />
                    </div>
                    <label className="grid min-w-0 gap-2">
                      {t("geo.city")}
                      <TextField.Input maxLength={80} value={geo.city} onChange={event => setGeo({ ...geo, city: event.target.value })} />
                    </label>
                    {(["latitude", "longitude"] as const).map(key => {
                      const limit = key === "latitude" ? 90 : 180;
                      return <label key={key} className="grid min-w-0 gap-2">
                        {t(key === "latitude" ? "geo.lat" : "geo.lng")}
                        <TextField.Input type="number" step="any" required min={-limit} max={limit}
                          value={geo[key]} onChange={event => setGeo({ ...geo, [key]: event.target.value })} />
                      </label>;
                    })}
                  </div>
                )}
              </fieldset>

              <Flex justify="end" mt="4" gap="2">
                <Button
                  variant="secondary"
                  onClick={handleGoBack}
                >
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={loading}>
                  {loading
                    ? t("common.savingChanges")
                    : t("common.saveChanges")}
                </Button>
              </Flex>
            </Flex>
          </form>
        </Card>
      </div>
    </Box>
  );
};

export default EditAgent;
