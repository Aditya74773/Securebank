{{- define "securebank.labels" -}}
app.kubernetes.io/part-of: securebank
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end -}}
