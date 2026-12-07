variable "name" { type = string }
variable "cluster_version" {
  type    = string
  default = "1.30"
}
variable "cluster_role_arn" { type = string }
variable "nodes_role_arn" { type = string }
variable "subnet_ids" { type = list(string) }
variable "instance_types" {
  type    = list(string)
  default = ["t3.medium"]
}
variable "desired_size" {
  type    = number
  default = 2
}
variable "min_size" {
  type    = number
  default = 2
}
variable "max_size" {
  type    = number
  default = 5
}
variable "tags" {
  type    = map(string)
  default = {}
}
